// .ydd/.ydr → .glb (posição, normal, UV, índices; Z-up do GTA vira Y-up) e .ytd → PNG por textura.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using CodeWalker.GameFiles;
using CodeWalker.Utils;

namespace VellumCW;

public static class Convert
{
    static IEnumerable<Drawable> DrawablesOf(string file)
    {
        var data = File.ReadAllBytes(file);
        var lower = file.ToLowerInvariant();
        if (lower.EndsWith(".ydd"))
        {
            var ydd = RpfFile.GetFile<YddFile>(null, data);
            return ydd?.Dict?.Values?.ToList() ?? new List<Drawable>();
        }
        if (lower.EndsWith(".ydr"))
        {
            var ydr = RpfFile.GetFile<YdrFile>(null, data);
            return ydr?.Drawable != null ? new[] { ydr.Drawable } : Array.Empty<Drawable>();
        }
        throw new Exception("tipo de modelo não suportado");
    }

    public static object Model(string file, string outFile)
    {
        var glb = new GlbWriter();
        int meshes = 0;
        foreach (var d in DrawablesOf(file))
        {
            // LOD principal: High; se vier vazio (algumas peças só têm Med/Low), usa o próximo.
            var lods = d.DrawableModels;
            var models = new[] { lods?.High, lods?.Med, lods?.Low, lods?.VLow }.FirstOrDefault(x => x != null && x.Any(m => m?.Geometries?.Length > 0));
            if (models == null) continue;
            foreach (var m in models)
            {
                if (m?.Geometries == null) continue;
                foreach (var g in m.Geometries)
                {
                    if (glb.AddGeometry(g)) meshes++;
                }
            }
        }
        if (meshes == 0) return new { ok = false, error = $"{Path.GetFileName(file)}: nenhuma malha legível (arquivo vazio, corrompido ou só com LOD sem geometria)" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, glb.Build());
        return new { ok = true, file = outFile, meshes };
    }

    public static object Textures(string file, string outDir)
    {
        var data = File.ReadAllBytes(file);
        var ytd = RpfFile.GetFile<YtdFile>(null, data);
        var list = ytd?.TextureDict?.Textures?.data_items;
        if (list == null) return new { ok = false, error = "o .ytd não tem texturas" };
        Directory.CreateDirectory(outDir);
        var result = new List<object>();
        for (int i = 0; i < list.Length; i++)
        {
            var t = list[i];
            string png = null;
            string error = null;
            try
            {
                var px = Pixels(t);
                if (px == null) error = $"formato {t.Format} não decodificado";
                else if (IsEmpty(px)) error = "textura vazia (todos os pixels zerados)";
                else
                {
                    png = Path.Combine(outDir, $"{i}.png");
                    File.WriteAllBytes(png, Png.Encode(px, t.Width, t.Height));
                }
            }
            catch (Exception e) { png = null; error = e.Message; }
            string dds = null;
            try
            {
                var bytes = DDSIO.GetDDSFile(t);
                if (bytes != null) { dds = Path.Combine(outDir, $"{i}.dds"); File.WriteAllBytes(dds, bytes); }
            }
            catch { dds = null; }
            result.Add(new { name = t.Name, width = (int)t.Width, height = (int)t.Height, format = t.Format.ToString().Replace("D3DFMT_", ""), levels = (int)t.Levels, png, dds, error });
        }
        return new { ok = true, textures = result };
    }

    /// Mip 0 em RGBA8. BC7 pelo decodificador próprio; o resto pelo CodeWalker, que devolve BGRA.
    static byte[] Pixels(Texture t)
    {
        int w = t.Width, h = t.Height;
        if (t.Format == TextureFormat.D3DFMT_BC7) return Bc7.Decode(t.Data?.FullData, w, h);
        var px = DDSIO.GetPixels(t, 0);
        if (px == null || px.Length < w * h * 4) return null;
        if (t.Format != TextureFormat.D3DFMT_A8)
            for (int i = 0; i < w * h * 4; i += 4) (px[i], px[i + 2]) = (px[i + 2], px[i]);
        if (t.Format == TextureFormat.D3DFMT_X8R8G8B8)
            for (int i = 3; i < w * h * 4; i += 4) px[i] = 255;
        return px;
    }

    static bool IsEmpty(byte[] px)
    {
        for (int i = 0; i < px.Length; i++) if (px[i] != 0) return false;
        return true;
    }
}

/// glTF binário mínimo: uma malha por geometria, material vazio (o VELLUM aplica o PBR de estúdio).
public class GlbWriter
{
    readonly MemoryStream bin = new();
    readonly List<object> accessors = new();
    readonly List<object> views = new();
    readonly List<object> meshes = new();
    readonly List<object> nodes = new();

    int View(byte[] bytes, int target)
    {
        while (bin.Length % 4 != 0) bin.WriteByte(0);
        var offset = (int)bin.Length;
        bin.Write(bytes, 0, bytes.Length);
        views.Add(new { buffer = 0, byteOffset = offset, byteLength = bytes.Length, target });
        return views.Count - 1;
    }

    int Accessor(float[] data, int comps, string type, bool minmax)
    {
        var bytes = new byte[data.Length * 4];
        Buffer.BlockCopy(data, 0, bytes, 0, bytes.Length);
        var view = View(bytes, 34962);
        var count = data.Length / comps;
        if (minmax)
        {
            var min = new float[comps];
            var max = new float[comps];
            for (int c = 0; c < comps; c++) { min[c] = float.MaxValue; max[c] = float.MinValue; }
            for (int v = 0; v < count; v++)
                for (int c = 0; c < comps; c++) { var x = data[v * comps + c]; if (x < min[c]) min[c] = x; if (x > max[c]) max[c] = x; }
            accessors.Add(new { bufferView = view, componentType = 5126, count, type, min, max });
        }
        else accessors.Add(new { bufferView = view, componentType = 5126, count, type });
        return accessors.Count - 1;
    }

    public bool AddGeometry(DrawableGeometry g)
    {
        var vd = g?.VertexData;
        var info = vd?.Info;
        var idx = g?.IndexBuffer?.Indices;
        if (vd == null || info == null || vd.VertexBytes == null || idx == null || vd.VertexCount == 0) return false;
        int n = vd.VertexCount;
        uint flags = info.Flags;
        bool Has(VertexSemantics s) => ((flags >> (int)s) & 1) == 1;
        if (!Has(VertexSemantics.Position)) return false;
        var posType = info.GetComponentType((int)VertexSemantics.Position);

        var pos = new float[n * 3];
        float[] nor = Has(VertexSemantics.Normal) ? new float[n * 3] : null;
        float[] uv = Has(VertexSemantics.TexCoord0) ? new float[n * 2] : null;
        var uvType = uv != null ? info.GetComponentType((int)VertexSemantics.TexCoord0) : VertexComponentType.Nothing;
        var norType = nor != null ? info.GetComponentType((int)VertexSemantics.Normal) : VertexComponentType.Nothing;
        for (int v = 0; v < n; v++)
        {
            SharpDX.Vector3 p = posType switch
            {
                VertexComponentType.Float4 => new SharpDX.Vector3(vd.GetVector4(v, (int)VertexSemantics.Position).X, vd.GetVector4(v, (int)VertexSemantics.Position).Y, vd.GetVector4(v, (int)VertexSemantics.Position).Z),
                VertexComponentType.Half4 => new SharpDX.Vector3(vd.GetHalf4(v, (int)VertexSemantics.Position).X, vd.GetHalf4(v, (int)VertexSemantics.Position).Y, vd.GetHalf4(v, (int)VertexSemantics.Position).Z),
                _ => vd.GetVector3(v, (int)VertexSemantics.Position),
            };
            // Vértice com NaN/infinito estraga a caixa da malha e o modelo some no viewport.
            if (!float.IsFinite(p.X) || !float.IsFinite(p.Y) || !float.IsFinite(p.Z)) p = SharpDX.Vector3.Zero;
            // GTA: Z para cima, Y para frente. glTF: Y para cima, Z para a câmera.
            pos[v * 3] = p.X; pos[v * 3 + 1] = p.Z; pos[v * 3 + 2] = -p.Y;
            if (nor != null)
            {
                SharpDX.Vector3 q = norType == VertexComponentType.Float3 ? vd.GetVector3(v, (int)VertexSemantics.Normal) : new SharpDX.Vector3(0, 0, 1);
                nor[v * 3] = q.X; nor[v * 3 + 1] = q.Z; nor[v * 3 + 2] = -q.Y;
            }
            if (uv != null)
            {
                if (uvType == VertexComponentType.Half2) { var h = vd.GetHalf2(v, (int)VertexSemantics.TexCoord0); uv[v * 2] = h.X; uv[v * 2 + 1] = h.Y; }
                else if (uvType == VertexComponentType.Float2) { var f = vd.GetVector2(v, (int)VertexSemantics.TexCoord0); uv[v * 2] = f.X; uv[v * 2 + 1] = f.Y; }
            }
        }
        var attrs = new Dictionary<string, int> { ["POSITION"] = Accessor(pos, 3, "VEC3", true) };
        if (nor != null && norType == VertexComponentType.Float3) attrs["NORMAL"] = Accessor(nor, 3, "VEC3", false);
        if (uv != null && (uvType == VertexComponentType.Half2 || uvType == VertexComponentType.Float2)) attrs["TEXCOORD_0"] = Accessor(uv, 2, "VEC2", false);

        // Só triângulos completos e com índices dentro da malha (índice fora quebra o WebGL).
        var tris = new List<uint>(idx.Length);
        for (int i = 0; i + 2 < idx.Length; i += 3)
        {
            uint a = idx[i], b = idx[i + 1], c = idx[i + 2];
            if (a < n && b < n && c < n) { tris.Add(a); tris.Add(b); tris.Add(c); }
        }
        if (tris.Count == 0) return false;
        var ib = tris.ToArray();
        var ibytes = new byte[ib.Length * 4];
        Buffer.BlockCopy(ib, 0, ibytes, 0, ibytes.Length);
        var iv = View(ibytes, 34963);
        accessors.Add(new { bufferView = iv, componentType = 5125, count = ib.Length, type = "SCALAR" });
        var ia = accessors.Count - 1;

        meshes.Add(new { primitives = new[] { new { attributes = attrs, indices = ia, mode = 4 } } });
        nodes.Add(new { mesh = meshes.Count - 1 });
        return true;
    }

    public byte[] Build()
    {
        while (bin.Length % 4 != 0) bin.WriteByte(0);
        var doc = new
        {
            asset = new { version = "2.0", generator = "VELLUM vellum-cw" },
            scene = 0,
            scenes = new[] { new { nodes = Enumerable.Range(0, nodes.Count).ToArray() } },
            nodes,
            meshes,
            accessors,
            bufferViews = views,
            buffers = new[] { new { byteLength = (int)bin.Length } },
        };
        var json = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(doc));
        var pad = (4 - json.Length % 4) % 4;
        var jsonPadded = new byte[json.Length + pad];
        Array.Copy(json, jsonPadded, json.Length);
        for (int i = json.Length; i < jsonPadded.Length; i++) jsonPadded[i] = 0x20;
        var body = bin.ToArray();
        using var o = new MemoryStream();
        using var w = new BinaryWriter(o);
        w.Write(0x46546C67u); w.Write(2u); w.Write((uint)(12 + 8 + jsonPadded.Length + 8 + body.Length));
        w.Write((uint)jsonPadded.Length); w.Write(0x4E4F534Au); w.Write(jsonPadded);
        w.Write((uint)body.Length); w.Write(0x004E4942u); w.Write(body);
        w.Flush();
        return o.ToArray();
    }
}

/// PNG RGBA 8 bits sem dependência (zlib do .NET).
public static class Png
{
    static readonly uint[] Crc = Enumerable.Range(0, 256).Select(n =>
    {
        uint c = (uint)n;
        for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
        return c;
    }).ToArray();

    static uint Crc32(byte[] b, int off, int len)
    {
        uint c = 0xFFFFFFFFu;
        for (int i = off; i < off + len; i++) c = Crc[(c ^ b[i]) & 0xFF] ^ (c >> 8);
        return c ^ 0xFFFFFFFFu;
    }

    static void Chunk(Stream s, string type, byte[] data)
    {
        var len = BitConverter.GetBytes(data.Length); Array.Reverse(len); s.Write(len, 0, 4);
        var buf = new byte[4 + data.Length];
        Encoding.ASCII.GetBytes(type).CopyTo(buf, 0);
        data.CopyTo(buf, 4);
        s.Write(buf, 0, buf.Length);
        var crc = BitConverter.GetBytes(Crc32(buf, 0, buf.Length)); Array.Reverse(crc); s.Write(crc, 0, 4);
    }

    public static byte[] Encode(byte[] rgba, int w, int h)
    {
        using var raw = new MemoryStream();
        using (var z = new System.IO.Compression.ZLibStream(raw, System.IO.Compression.CompressionLevel.Fastest, true))
        {
            var row = new byte[w * 4 + 1];
            for (int y = 0; y < h; y++)
            {
                row[0] = 0;
                Buffer.BlockCopy(rgba, y * w * 4, row, 1, w * 4);
                z.Write(row, 0, row.Length);
            }
        }
        using var o = new MemoryStream();
        o.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        var ihdr = new byte[13];
        var wb = BitConverter.GetBytes(w); Array.Reverse(wb); wb.CopyTo(ihdr, 0);
        var hb = BitConverter.GetBytes(h); Array.Reverse(hb); hb.CopyTo(ihdr, 4);
        ihdr[8] = 8; ihdr[9] = 6;
        Chunk(o, "IHDR", ihdr);
        Chunk(o, "IDAT", raw.ToArray());
        Chunk(o, "IEND", Array.Empty<byte>());
        return o.ToArray();
    }
}
