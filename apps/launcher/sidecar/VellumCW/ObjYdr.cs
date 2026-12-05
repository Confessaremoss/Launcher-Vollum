// .obj → .ydr de prop (pelúcia): um shader default.sps por material, textura difusa pelo nome, malha estática
// sem esqueleto, no layout de vértice GTAV1 (posição, normal, cor, UV), via XML do CodeWalker.
// Entrada: { cmd:"objydr", obj, out, name, textures:{ material: nomeDaTextura }, yUp?:true, scale?:1, pivot?:[x,y,z], rot?:[x,y,z], skip?:[nomes de malha] }
// Saída: { ok, meshes:[{name, material, triangles}], bbMin, bbMax, bsCentre, bsRadius, triangles }
// O que não dá para garantir aqui: aparência in-game (o default.sps não tem normal/specular) e colisão (não há).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml;
using CodeWalker.GameFiles;
using SharpDX;

namespace VellumCW;

public static class ObjYdr
{
    static readonly Regex NameRe = new("^[a-z][a-z0-9_]{1,62}$");
    static string F(float v) => v.ToString("0.######", CultureInfo.InvariantCulture);
    static float P(string s) => float.Parse(s, NumberStyles.Float, CultureInfo.InvariantCulture);
    const int MaxVerts = 65000;

    public sealed class Mesh { public string Name; public string Material; public List<int[]> Corners = new(); }

    /// Lê o .obj: malhas por "o"/"g", material por "usemtl"; polígonos viram triângulos em leque.
    public static (List<Vector3> v, List<Vector2> vt, List<Vector3> vn, List<Mesh> meshes) Parse(string text)
    {
        var v = new List<Vector3>(); var vt = new List<Vector2>(); var vn = new List<Vector3>();
        var meshes = new List<Mesh>();
        string obj = "malha", mat = "default";
        Mesh cur = null;
        Mesh Current()
        {
            if (cur != null && cur.Name == obj && cur.Material == mat) return cur;
            cur = meshes.FirstOrDefault(m => m.Name == obj && m.Material == mat);
            if (cur == null) { cur = new Mesh { Name = obj, Material = mat }; meshes.Add(cur); }
            return cur;
        }
        foreach (var raw in text.Split('\n'))
        {
            var line = raw.Trim();
            if (line.Length == 0 || line[0] == '#') continue;
            var t = line.Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
            switch (t[0])
            {
                case "v": v.Add(new Vector3(P(t[1]), P(t[2]), P(t[3]))); break;
                case "vt": vt.Add(new Vector2(P(t[1]), t.Length > 2 ? P(t[2]) : 0)); break;
                case "vn": vn.Add(new Vector3(P(t[1]), P(t[2]), P(t[3]))); break;
                case "o": case "g": obj = t.Length > 1 ? string.Join(" ", t.Skip(1)) : "malha"; break;
                case "usemtl": mat = t.Length > 1 ? t[1] : "default"; break;
                case "f":
                    {
                        var idx = t.Skip(1).Select(c =>
                        {
                            var p = c.Split('/');
                            int r(int k, int n)
                            {
                                if (k >= p.Length || p[k].Length == 0) return -1;
                                int i = int.Parse(p[k], CultureInfo.InvariantCulture);
                                return i < 0 ? n + i : i - 1; // índice negativo do .obj conta a partir do fim
                            }
                            return new[] { r(0, v.Count), r(1, vt.Count), r(2, vn.Count) };
                        }).ToArray();
                        var m = Current();
                        for (int k = 1; k + 1 < idx.Length; k++) { m.Corners.Add(idx[0]); m.Corners.Add(idx[k]); m.Corners.Add(idx[k + 1]); }
                        break;
                    }
            }
        }
        meshes.RemoveAll(m => m.Corners.Count == 0);
        return (v, vt, vn, meshes);
    }

    public static object Build(JsonNode req)
    {
        var name = ((string)req["name"] ?? "").Trim().ToLowerInvariant();
        var objFile = (string)req["obj"];
        var outFile = (string)req["out"];
        bool yUp = req["yUp"] == null || (bool)req["yUp"];
        float scale = req["scale"] != null ? (float)req["scale"] : 1f;
        // Pivô (ponto do .obj que vira a origem do modelo = ponto de encaixe/pendurar) e rotação do modelo (graus, no .obj).
        Vector3 V3(JsonNode n) => n is JsonArray arr && arr.Count == 3 ? new Vector3((float)arr[0], (float)arr[1], (float)arr[2]) : Vector3.Zero;
        var pivot = V3(req["pivot"]);
        var rotDeg = V3(req["rot"]);
        var rot = Matrix.RotationYawPitchRoll(MathUtil.DegreesToRadians(rotDeg.Y), MathUtil.DegreesToRadians(rotDeg.X), MathUtil.DegreesToRadians(rotDeg.Z));
        if (!(scale > 0.00001f && scale < 1000f)) return new { ok = false, error = "escala inválida" };
        var skip = new HashSet<string>((req["skip"]?.AsArray() ?? new JsonArray()).Select(x => (string)x));
        var texOf = req["textures"] as JsonObject;
        if (!NameRe.IsMatch(name)) return new { ok = false, error = "nome inválido (minúsculas, números e _, começando por letra)" };
        if (string.IsNullOrEmpty(objFile) || string.IsNullOrEmpty(outFile)) return new { ok = false, error = "faltou obj/out" };

        var (v, vt, vn, all) = Parse(File.ReadAllText(objFile));
        var meshes = all.Where(m => !skip.Contains(m.Name)).ToList();
        if (meshes.Count == 0) return new { ok = false, error = "o .obj não tem faces (ou todas as malhas foram desmarcadas)" };
        // Blender/OBJ: Y para cima. GTA: Z para cima. (x, y, z) → (x, -z, y).
        Vector3 Pos(int i) { var p = Vector3.TransformNormal(v[i] - pivot, rot) * scale; return yUp ? new Vector3(p.X, -p.Z, p.Y) : p; }
        Vector3 Nrm(int i) { var n = Vector3.Normalize(Vector3.TransformNormal(vn[i], rot)); return yUp ? new Vector3(n.X, -n.Z, n.Y) : n; }

        // Um shader por material.
        var materials = meshes.Select(m => m.Material).Distinct().ToList();
        if (materials.Count > 32) return new { ok = false, error = $"{materials.Count} materiais: junte em até 32 (cada um vira um shader)" };
        var sb = new StringBuilder();
        var min = new Vector3(float.MaxValue); var max = new Vector3(float.MinValue);
        var geoms = new StringBuilder();
        int tris = 0;
        foreach (var mat in materials)
        {
            var corners = meshes.Where(m => m.Material == mat).SelectMany(m => m.Corners).ToList();
            for (int start = 0; start < corners.Count; start += MaxVerts - MaxVerts % 3)
            {
                var part = corners.Skip(start).Take(MaxVerts - MaxVerts % 3).ToList();
                var map = new Dictionary<(int, int, int), int>();
                var data = new StringBuilder();
                var ind = new StringBuilder();
                var gmin = new Vector3(float.MaxValue); var gmax = new Vector3(float.MinValue);
                for (int c = 0; c < part.Count; c += 3)
                {
                    // Sem normal no .obj: normal da face.
                    var a = Pos(part[c][0]); var b = Pos(part[c + 1][0]); var d = Pos(part[c + 2][0]);
                    var fn = Vector3.Normalize(Vector3.Cross(b - a, d - a));
                    for (int k = 0; k < 3; k++)
                    {
                        var key = (part[c + k][0], part[c + k][1], part[c + k][2]);
                        if (key.Item1 < 0 || key.Item1 >= v.Count) return new { ok = false, error = "face aponta para vértice que não existe" };
                        if (!map.TryGetValue(key, out int id))
                        {
                            id = map.Count; map[key] = id;
                            var p = Pos(key.Item1);
                            var n = key.Item3 >= 0 && key.Item3 < vn.Count ? Nrm(key.Item3) : fn;
                            if (float.IsNaN(n.X)) n = Vector3.UnitZ;
                            var uv = key.Item2 >= 0 && key.Item2 < vt.Count ? vt[key.Item2] : Vector2.Zero;
                            // DirectX: V invertido em relação ao .obj.
                            data.Append($"{F(p.X)} {F(p.Y)} {F(p.Z)}   {F(n.X)} {F(n.Y)} {F(n.Z)}   255 255 255 255   {F(uv.X)} {F(1 - uv.Y)}\n");
                            gmin = Vector3.Min(gmin, p); gmax = Vector3.Max(gmax, p);
                        }
                        ind.Append(id).Append(' ');
                    }
                    tris++;
                }
                min = Vector3.Min(min, gmin); max = Vector3.Max(max, gmax);
                geoms.Append($@"
          <Item>
            <ShaderIndex value=""{materials.IndexOf(mat)}"" />
            <BoundingBoxMin x=""{F(gmin.X)}"" y=""{F(gmin.Y)}"" z=""{F(gmin.Z)}"" w=""0"" />
            <BoundingBoxMax x=""{F(gmax.X)}"" y=""{F(gmax.Y)}"" z=""{F(gmax.Z)}"" w=""0"" />
            <VertexBuffer>
              <Flags value=""0"" />
              <Layout type=""GTAV1""><Position /><Normal /><Colour0 /><TexCoord0 /></Layout>
              <Data>
{data}</Data>
            </VertexBuffer>
            <IndexBuffer><Data>{ind.ToString().Trim()}</Data></IndexBuffer>
          </Item>");
            }
        }
        var centre = (min + max) * 0.5f;
        float radius = 0;
        foreach (var m in meshes) foreach (var c in m.Corners) radius = Math.Max(radius, (Pos(c[0]) - centre).Length());
        if (radius <= 0 || radius > 50) return new { ok = false, error = $"tamanho fora do normal (raio {F(radius)} m): confira a escala do .obj (metros)" };

        var shaders = new StringBuilder();
        foreach (var mat in materials)
        {
            var tex = (string)texOf?[mat] ?? name;
            shaders.Append($@"
      <Item>
        <Name>default</Name>
        <FileName>default.sps</FileName>
        <RenderBucket value=""0"" />
        <Parameters>
          <Item name=""DiffuseSampler"" type=""Texture""><Name>{SecurityElement.Escape(tex.ToLowerInvariant())}</Name></Item>
          <Item name=""matMaterialColorScale"" type=""Vector"" x=""1"" y=""0"" z=""0"" w=""1"" />
          <Item name=""HardAlphaBlend"" type=""Vector"" x=""0"" y=""0"" z=""0"" w=""0"" />
          <Item name=""useTessellation"" type=""Vector"" x=""0"" y=""0"" z=""0"" w=""0"" />
          <Item name=""wetnessMultiplier"" type=""Vector"" x=""1"" y=""0"" z=""0"" w=""0"" />
          <Item name=""globalAnimUV0"" type=""Vector"" x=""1"" y=""0"" z=""0"" w=""0"" />
          <Item name=""globalAnimUV1"" type=""Vector"" x=""0"" y=""1"" z=""0"" w=""0"" />
        </Parameters>
      </Item>");
        }
        var xml = $@"<?xml version=""1.0"" encoding=""UTF-8""?>
<Drawable>
  <Name>{name}</Name>
  <BoundingSphereCenter x=""{F(centre.X)}"" y=""{F(centre.Y)}"" z=""{F(centre.Z)}"" />
  <BoundingSphereRadius value=""{F(radius)}"" />
  <BoundingBoxMin x=""{F(min.X)}"" y=""{F(min.Y)}"" z=""{F(min.Z)}"" />
  <BoundingBoxMax x=""{F(max.X)}"" y=""{F(max.Y)}"" z=""{F(max.Z)}"" />
  <LodDistHigh value=""9998"" />
  <LodDistMed value=""9998"" />
  <LodDistLow value=""9998"" />
  <LodDistVlow value=""9998"" />
  <FlagsHigh value=""1"" />
  <FlagsMed value=""0"" />
  <FlagsLow value=""0"" />
  <FlagsVlow value=""0"" />
  <ShaderGroup>
    <Shaders>{shaders}
    </Shaders>
  </ShaderGroup>
  <DrawableModelsHigh>
    <Item>
      <RenderMask value=""255"" />
      <Flags value=""0"" />
      <HasSkin value=""0"" />
      <BoneIndex value=""0"" />
      <Unknown1 value=""0"" />
      <Geometries>{geoms}
      </Geometries>
    </Item>
  </DrawableModelsHigh>
</Drawable>";
        var doc = new XmlDocument();
        doc.LoadXml(xml);
        var bytes = XmlMeta.GetData(doc, MetaFormat.Ydr, Path.GetDirectoryName(Path.GetFullPath(outFile)));
        if (bytes == null || bytes.Length < 16) return new { ok = false, error = "CodeWalker não gerou o .ydr" };
        var back = Convert.LoadRes<YdrFile>(bytes);
        var geomsBack = back?.Drawable?.DrawableModels?.High?.FirstOrDefault()?.Geometries;
        if (geomsBack == null || geomsBack.Length == 0 || geomsBack.Sum(g => (long)g.IndicesCount) != tris * 3L)
            return new { ok = false, error = ".ydr gerado não confere ao reler (geometria)" };
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outFile)));
        File.WriteAllBytes(outFile, bytes);
        return new
        {
            ok = true,
            triangles = tris,
            meshes = all.Select(m => new { name = m.Name, material = m.Material, triangles = m.Corners.Count / 3, skipped = skip.Contains(m.Name) }).ToArray(),
            bbMin = new { x = min.X, y = min.Y, z = min.Z },
            bbMax = new { x = max.X, y = max.Y, z = max.Z },
            bsCentre = new { x = centre.X, y = centre.Y, z = centre.Z },
            bsRadius = radius,
        };
    }
}
