// .ytyp de pelúcia/prop: um CBaseArchetypeDef por modelo, no mesmo formato do pack de referência
// (pelucia_valorant): lodDist 90, hdTextureDist 60, ASSET_TYPE_DRAWABLE, textureDictionary/clipDictionary
// com o nome do modelo e flags 0x200 quando há .ycd (o valor que o pack de referência usa).
// Entrada: { cmd:"ytyp", out, name, tex?(dicionário de textura; padrão = name), file?(ydr), clip?(bool), bbMin?, bbMax?, bsCentre?, bsRadius? }
// Sem "file", usa a caixa recebida (selftest). Saída: { ok, bbMin, bbMax, bsCentre, bsRadius }.
using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml;
using CodeWalker.GameFiles;
using SharpDX;

namespace VellumCW;

public static class Ytyp
{
    /// Ossos do .ydr (o jogo prende componentes e efeitos neles; sem esqueleto a arma não tem gun_root).
    /// Ossos do .ydr/.ydd: nomes (pré-voo do export de arma) e transformação local de cada osso
    /// (tag, pai, posição, rotação, escala) para montar o esqueleto de bind no launcher (prévia da pelúcia).
    public static object Bones(string file)
    {
        var data = File.ReadAllBytes(file);
        if (data.Length < 16 || BitConverter.ToUInt32(data, 0) != 0x37435352) return new { ok = false, error = $"{Path.GetFileName(file)} não é RSC7" };
        DrawableBase d = null;
        Exception readError = null;
        try { d = Convert.LoadRes<YdrFile>(data)?.Drawable; } catch (Exception e) { d = null; readError = e; }
        if (d?.Skeleton == null)
        {
            try { d = Convert.LoadRes<YddFile>(data)?.Drawables?.FirstOrDefault(x => x?.Skeleton != null) ?? d; } catch { }
        }
        if (d == null) return new { ok = false, error = readError != null ? $"ler o .ydr: {readError.GetType().Name}: {readError.Message} (em {Fail.Where(readError)})" : $"{Path.GetFileName(file)}: sem drawable" };
        var items = d.Skeleton?.Bones?.Items?.Where(b => b != null).ToArray() ?? Array.Empty<Bone>();
        var bones = items.Select(b => b.Name ?? "").ToArray();
        var xf = items.Select(b => new
        {
            tag = (int)b.Tag,
            name = b.Name ?? "",
            parent = (int)b.ParentIndex,
            t = new[] { b.Translation.X, b.Translation.Y, b.Translation.Z },
            q = new[] { b.Rotation.X, b.Rotation.Y, b.Rotation.Z, b.Rotation.W },
            s = new[] { b.Scale.X, b.Scale.Y, b.Scale.Z },
        }).ToArray();
        var geoms = d.DrawableModels?.High?.Sum(m => m?.Geometries?.Length ?? 0) ?? 0;
        return new { ok = true, skeleton = d.Skeleton != null, bones, xf, geometries = geoms };
    }

    static readonly Regex NameRe = new("^[a-z][a-z0-9_]{1,62}$");
    static string F(float v) => v.ToString("0.######", CultureInfo.InvariantCulture);
    static string V(string tag, Vector3 v) => $"<{tag} x=\"{F(v.X)}\" y=\"{F(v.Y)}\" z=\"{F(v.Z)}\" />";
    static Vector3 Vec(JsonNode n, Vector3 d) => n == null ? d : new Vector3((float)n["x"], (float)n["y"], (float)n["z"]);

    public static object Build(JsonNode req)
    {
        var name = ((string)req["name"] ?? "").Trim().ToLowerInvariant();
        var outFile = (string)req["out"];
        var file = (string)req["file"];
        bool clip = req["clip"] != null && (bool)req["clip"];
        // Dicionário de textura do archetype: tem que existir no stream (sem ele o modelo não carrega).
        var tex = ((string)req["tex"] ?? name).Trim().ToLowerInvariant();
        if (!NameRe.IsMatch(tex)) return new { ok = false, error = $"textura \"{tex}\" inválida" };
        if (!NameRe.IsMatch(name)) return new { ok = false, error = "nome inválido (minúsculas, números e _, começando por letra)" };
        if (string.IsNullOrEmpty(outFile)) return new { ok = false, error = "faltou out" };

        Vector3 min, max, centre; float radius;
        if (!string.IsNullOrEmpty(file))
        {
            var data = File.ReadAllBytes(file);
            if (data.Length < 16 || BitConverter.ToUInt32(data, 0) != 0x37435352)
                return new { ok = false, error = $"{Path.GetFileName(file)} não é RSC7 (criptografado pelo Escrow ou não é .ydr)" };
            var ydr = Fail.Step("ler o .ydr para o .ytyp", () => Convert.LoadRes<YdrFile>(data));
            var d = ydr?.Drawable;
            if (d == null) return new { ok = false, error = $"{Path.GetFileName(file)}: .ydr sem drawable" };
            min = d.BoundingBoxMin; max = d.BoundingBoxMax; centre = d.BoundingCenter; radius = d.BoundingSphereRadius;
        }
        else
        {
            min = Vec(req["bbMin"], new Vector3(-0.5f)); max = Vec(req["bbMax"], new Vector3(0.5f));
            centre = Vec(req["bsCentre"], (min + max) * 0.5f);
            radius = req["bsRadius"] != null ? (float)req["bsRadius"] : (max - min).Length() * 0.5f;
        }
        if (!(max.X >= min.X && max.Y >= min.Y && max.Z >= min.Z) || float.IsNaN(radius) || radius <= 0 || radius > 500)
            return new { ok = false, error = $"{name}: caixa do modelo inválida (bounds {F(min.X)},{F(min.Y)},{F(min.Z)} → {F(max.X)},{F(max.Y)},{F(max.Z)})" };

        var n = SecurityElement.Escape(name);
        var xml = $@"<?xml version=""1.0"" encoding=""UTF-8""?>
<CMapTypes>
  <extensions />
  <archetypes>
    <Item type=""CBaseArchetypeDef"">
      <lodDist value=""90"" />
      <flags value=""{(clip ? 512 : 0)}"" />
      <specialAttribute value=""0"" />
      {V("bbMin", min)}
      {V("bbMax", max)}
      {V("bsCentre", centre)}
      <bsRadius value=""{F(radius)}"" />
      <hdTextureDist value=""60"" />
      <name>{n}</name>
      <textureDictionary>{SecurityElement.Escape(tex)}</textureDictionary>
      <clipDictionary>{(clip ? n : "")}</clipDictionary>
      <drawableDictionary />
      <physicsDictionary />
      <assetType>ASSET_TYPE_DRAWABLE</assetType>
      <assetName>{n}</assetName>
      <extensions />
    </Item>
  </archetypes>
  <name>{n}</name>
  <dependencies />
  <compositeEntityTypes />
</CMapTypes>";
        var doc = new XmlDocument();
        doc.LoadXml(xml);
        var bytes = XmlMeta.GetData(doc, MetaFormat.RSC, outFile);
        if (bytes == null || bytes.Length < 16) return new { ok = false, error = "CodeWalker não gerou o .ytyp" };

        // Relê o que foi gerado: o arquivo só sai se o archetype voltar com o nome, a textura e o clip certos.
        var back = Convert.LoadRes<YtypFile>(bytes);
        var a = back?.AllArchetypes?.FirstOrDefault();
        var h = JenkHash.GenHash(name);
        if (a == null || a.Hash.Hash != h || a.TextureDict.Hash != JenkHash.GenHash(tex) || (clip ? a.ClipDict.Hash != h : a.ClipDict.Hash != 0))
            return new { ok = false, error = $"{name}: .ytyp gerado não confere ao reler" };

        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outFile)));
        File.WriteAllBytes(outFile, bytes);
        return new
        {
            ok = true,
            bbMin = new { x = min.X, y = min.Y, z = min.Z },
            bbMax = new { x = max.X, y = max.Y, z = max.Z },
            bsCentre = new { x = centre.X, y = centre.Y, z = centre.Z },
            bsRadius = radius,
        };
    }
}
