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
    const uint RSC7 = 0x37435352;

    /// Recurso solto (arquivo .yft/.ydd/.ytd do disco, com cabeçalho RSC7 e comprimido) ou já
    /// extraído do .rpf (sem cabeçalho, descomprimido). GetFile(null, data) não descomprime.
    public static T LoadRes<T>(byte[] data) where T : class, PackedFile, new()
    {
        if (data.Length >= 16 && BitConverter.ToUInt32(data, 0) == RSC7)
        {
            var f = new T();
            RpfFile.LoadResourceFile(f, data, BitConverter.ToUInt32(data, 4));
            return f;
        }
        return RpfFile.GetFile<T>(null, data);
    }

    /// Arquivo de addon sem RSC7 no começo: criptografado (CFX Escrow/Tebex) ou não é recurso do GTA.
    static string NotResource(string file, byte[] data) =>
        data.Length >= 4 && BitConverter.ToUInt32(data, 0) != RSC7
            ? $"{Path.GetFileName(file)} não é um recurso RSC7 legível: provavelmente está criptografado pelo CFX Escrow (Tebex) ou não é um arquivo do GTA."
            : null;

    static IEnumerable<Drawable> DrawablesOf(string file)
    {
        var data = File.ReadAllBytes(file);
        var lower = file.ToLowerInvariant();
        if (lower.EndsWith(".ydd"))
        {
            var ydd = LoadRes<YddFile>(data);
            return ydd?.Dict?.Values?.ToList() ?? new List<Drawable>();
        }
        if (lower.EndsWith(".ydr"))
        {
            var ydr = LoadRes<YdrFile>(data);
            return ydr?.Drawable != null ? new[] { ydr.Drawable } : Array.Empty<Drawable>();
        }
        throw new Exception("tipo de modelo não suportado");
    }

    public static object Model(string file, string outFile)
    {
        if (file.ToLowerInvariant().EndsWith(".yft")) return Vehicle(file, outFile);
        var glb = new GlbWriter();
        int meshes = 0, skipped = 0;
        foreach (var d in DrawablesOf(file))
        {
            // LOD principal: High; se vier vazio (algumas peças só têm Med/Low), usa o próximo.
            var lods = d.DrawableModels;
            var models = new[] { lods?.High, lods?.Med, lods?.Low, lods?.VLow }.FirstOrDefault(x => x != null && x.Any(m => m?.Geometries?.Length > 0));
            if (models == null) continue;
            var geos = models.Where(m => m?.Geometries != null).SelectMany(m => m.Geometries).Where(g => g != null).ToList();
            // Planos auxiliares (sombra/decal: até 4 vértices ou 2 triângulos, achatados) viram um
            // quadrado chapado na frente da roupa. Só saem quando há outra malha de verdade.
            var real = geos.Where(g => !GlbWriter.IsAuxPlane(g)).ToList();
            if (real.Count > 0) { skipped += geos.Count - real.Count; geos = real; }
            int gi = 0;
            foreach (var g in geos)
            {
                gi++;
                // Nome e texturas no extras do glTF: o Estúdio de pelúcias usa para lista de malhas e para reaproveitar o .ytd.
                if (glb.AddGeometry(g, $"malha_{gi}", new { textures = ShaderTextures(g), samplers = ShaderSamplers(g) })) meshes++;
            }
        }
        if (meshes == 0) return new { ok = false, error = $"{Path.GetFileName(file)}: nenhuma malha legível (arquivo vazio, corrompido ou só com LOD sem geometria)" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, glb.Build());
        return new { ok = true, file = outFile, meshes, skipped };
    }

    /// Matriz absoluta de cada osso (TRS local encadeado até a raiz).
    internal static SharpDX.Matrix[] BoneMatrices(Skeleton sk)
    {
        var bones = sk?.Bones?.Items;
        if (bones == null) return Array.Empty<SharpDX.Matrix>();
        var abs = new SharpDX.Matrix[bones.Length];
        var done = new bool[bones.Length];
        SharpDX.Matrix Get(int i, int depth)
        {
            if (done[i] || depth > 256) return abs[i];
            var b = bones[i];
            var scale = b.Scale == SharpDX.Vector3.Zero ? SharpDX.Vector3.One : b.Scale;
            var local = SharpDX.Matrix.Scaling(scale) * SharpDX.Matrix.RotationQuaternion(b.Rotation) * SharpDX.Matrix.Translation(b.Translation);
            abs[i] = b.ParentIndex >= 0 && b.ParentIndex < bones.Length && b.ParentIndex != i ? local * Get(b.ParentIndex, depth + 1) : local;
            done[i] = true;
            return abs[i];
        }
        for (int i = 0; i < bones.Length; i++) Get(i, 0);
        return abs;
    }

    /// Nomes das texturas que o shader da geometria usa (para o mapa UV por slot).
    static string[] ShaderTextures(DrawableGeometry g)
    {
        var ps = g?.Shader?.ParametersList?.Parameters;
        if (ps == null) return Array.Empty<string>();
        return ps.Select(p => (p.Data as TextureBase)?.Name).Where(n => !string.IsNullOrEmpty(n)).Select(n => n.ToLowerInvariant()).Distinct().ToArray();
    }

    /// Parâmetro do shader → textura, pelo nome real do parâmetro (DiffuseSampler, DiffuseSampler2 = livery
    /// no UV1, BumpSampler, SpecSampler...). Nome desconhecido sai como param_<hash>.
    static Dictionary<string, string> ShaderSamplers(DrawableGeometry g)
    {
        var map = new Dictionary<string, string>();
        var pl = g?.Shader?.ParametersList;
        var ps = pl?.Parameters;
        if (ps == null) return map;
        for (int i = 0; i < ps.Length; i++)
        {
            var name = (ps[i]?.Data as TextureBase)?.Name;
            if (string.IsNullOrEmpty(name)) continue;
            uint h = pl.Hashes != null && i < pl.Hashes.Length ? (uint)pl.Hashes[i] : 0;
            var key = Enum.IsDefined(typeof(ShaderParamNames), h) ? ((ShaderParamNames)h).ToString() : $"param_{h:x8}";
            map[key] = name.ToLowerInvariant();
        }
        return map;
    }

    /// Balde de desenho do shader: 0 opaco, 1 alfa, 2 decal, 3 cutout (recorte). O 3D usa para o alfa.
    static string ShaderBucket(DrawableGeometry g) => (g?.Shader?.RenderBucket ?? 0) switch
    {
        1 => "alpha",
        2 => "decal",
        3 => "cutout",
        _ => "opaque",
    };

    /// .yft → .glb: uma malha por geometria do LOD High, no espaço do carro, com nome do osso
    /// (roda, vidro, porta...) e as texturas do shader nos extras.
    public static object Vehicle(string file, string outFile)
    {
        var data = File.ReadAllBytes(file);
        var bad = NotResource(file, data);
        if (bad != null) return new { ok = false, error = bad };
        YftFile yft;
        try { yft = LoadRes<YftFile>(data); }
        catch (Exception e) { return new { ok = false, error = $"{Path.GetFileName(file)}: não foi possível ler o .yft ({e.Message})" }; }
        var frag = yft?.Fragment;
        var drawables = new List<(DrawableBase d, string prefix)>();
        if (frag?.Drawable != null) drawables.Add((frag.Drawable, ""));
        var arr = frag?.DrawableArray?.data_items;
        if (arr != null) for (int i = 0; i < arr.Length; i++) if (arr[i] != null) drawables.Add((arr[i], $"extra{i}/"));
        if (drawables.Count == 0) return new { ok = false, error = $"{Path.GetFileName(file)}: .yft sem drawable" };
        var glb = new GlbWriter();
        int meshes = 0, bonesTotal = 0;
        foreach (var (d, prefix) in drawables)
        {
            var bones = d.Skeleton?.Bones?.Items ?? (frag.Drawable?.Skeleton?.Bones?.Items) ?? Array.Empty<Bone>();
            var abs = BoneMatrices(d.Skeleton ?? frag.Drawable?.Skeleton);
            bonesTotal = Math.Max(bonesTotal, bones.Length);
            var lods = d.DrawableModels;
            var models = new[] { lods?.High, lods?.Med, lods?.Low, lods?.VLow }.FirstOrDefault(x => x != null && x.Any(m => m?.Geometries?.Length > 0)) ?? Array.Empty<DrawableModel>();
            int mi = 0;
            foreach (var m in models)
            {
                mi++;
                if (m?.Geometries == null) continue;
                bool skinned = ((m.SkeletonBinding >> 8) & 0xFF) != 0;
                int bi = m.BoneIndex;
                string bone = bi < bones.Length ? bones[bi]?.Name ?? $"bone_{bi}" : $"bone_{bi}";
                SharpDX.Matrix? xf = !skinned && bi < abs.Length ? abs[bi] : null;
                int gi = 0;
                foreach (var g in m.Geometries)
                {
                    gi++;
                    if (g == null) continue;
                    var tex = ShaderTextures(g);
                    if (glb.AddGeometry(g, $"{prefix}{bone}#{mi}.{gi}", new { bone, textures = tex, samplers = ShaderSamplers(g), bucket = ShaderBucket(g) }, xf)) meshes++;
                }
            }
        }
        if (meshes == 0) return new { ok = false, error = $"{Path.GetFileName(file)}: nenhuma malha legível (High, Med, Low)" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, glb.Build());
        return new { ok = true, file = outFile, meshes, bones = bonesTotal };
    }

    /// Texturas do .ytd ou as embutidas (.ydd, .yft com o drawable principal e os extras, .ydr).
    /// Entrada nula ou com tamanho 0 é ignorada sozinha; antes, uma só derrubava o dicionário inteiro.
    static Texture[] TexturesOf(byte[] data)
    {
        static IEnumerable<Texture> Dict(DrawableBase d) => d?.ShaderGroup?.TextureDictionary?.Textures?.data_items ?? Array.Empty<Texture>();
        var tries = new Func<IEnumerable<Texture>>[]
        {
            () => LoadRes<YtdFile>(data)?.TextureDict?.Textures?.data_items,
            () => LoadRes<YddFile>(data)?.Dict?.Values?.SelectMany(d => Dict(d)),
            () =>
            {
                var f = LoadRes<YftFile>(data)?.Fragment;
                if (f == null) return null;
                var all = Dict(f.Drawable).AsEnumerable();
                foreach (var d in f.DrawableArray?.data_items ?? Array.Empty<FragDrawable>()) all = all.Concat(Dict(d));
                return all.Concat(Dict(f.DrawableCloth));
            },
            () => Dict(LoadRes<YdrFile>(data)?.Drawable),
        };
        foreach (var t in tries)
        {
            try
            {
                var r = t()?.Where(x => x != null && x.Width > 0 && !string.IsNullOrEmpty(x.Name))
                    .GroupBy(x => x.Name.ToLowerInvariant()).Select(g => g.First()).ToArray();
                if (r != null && r.Length > 0) return r;
            }
            catch { }
        }
        return Array.Empty<Texture>();
    }

    public static object Textures(string file, string outDir)
    {
        var data = File.ReadAllBytes(file);
        var list = TexturesOf(data);
        if (list.Length == 0) return new { ok = false, error = NotResource(file, data) ?? "o arquivo não tem texturas (nem .ytd nem embutidas)" };
        Directory.CreateDirectory(outDir);
        var result = new List<object>();
        for (int i = 0; i < list.Length; i++)
        {
            var t = list[i];
            string png = null, pngAlpha = null;
            string error = null;
            try
            {
                var px = Pixels(t);
                if (px == null) error = $"formato {t.Format} não decodificado";
                else if (IsBlank(px)) error = "a textura saiu zerada (RGB 0) — leitura falhou";
                else
                {
                    // Cópia com alfa original (exportação) e cópia opaca (visualização): o navegador
                    // pré-multiplica o alfa e pixel com alfa 0 perde a cor, a peça ficava preta.
                    pngAlpha = Path.Combine(outDir, $"{i}_alpha.png");
                    File.WriteAllBytes(pngAlpha, Png.Encode(px, t.Width, t.Height));
                    var opaque = (byte[])px.Clone();
                    for (int k = 3; k < opaque.Length; k += 4) opaque[k] = 255;
                    png = Path.Combine(outDir, $"{i}.png");
                    File.WriteAllBytes(png, Png.Encode(opaque, t.Width, t.Height));
                }
            }
            catch (Exception e) { png = null; pngAlpha = null; error = e.Message; }
            string dds = null;
            try
            {
                var bytes = DDSIO.GetDDSFile(t);
                if (bytes != null) { dds = Path.Combine(outDir, $"{i}.dds"); File.WriteAllBytes(dds, bytes); }
            }
            catch { dds = null; }
            result.Add(new { name = t.Name, width = (int)t.Width, height = (int)t.Height, format = t.Format.ToString().Replace("D3DFMT_", ""), levels = (int)t.Levels, png, pngAlpha, dds, error });
        }
        return new { ok = true, textures = result };
    }

    /// Mip 0 em RGBA8. Compressões BCn pelo BCnEncoder.Net; sem compressão lido direto.
    public static byte[] Pixels(Texture t)
    {
        int w = t.Width, h = t.Height;
        var data = t.Data?.FullData;
        if (data == null || w <= 0 || h <= 0) return null;
        BCnEncoder.Shared.CompressionFormat? bc = t.Format switch
        {
            TextureFormat.D3DFMT_DXT1 => BCnEncoder.Shared.CompressionFormat.Bc1WithAlpha,
            TextureFormat.D3DFMT_DXT3 => BCnEncoder.Shared.CompressionFormat.Bc2,
            TextureFormat.D3DFMT_DXT5 => BCnEncoder.Shared.CompressionFormat.Bc3,
            TextureFormat.D3DFMT_ATI1 => BCnEncoder.Shared.CompressionFormat.Bc4,
            TextureFormat.D3DFMT_ATI2 => BCnEncoder.Shared.CompressionFormat.Bc5,
            TextureFormat.D3DFMT_BC7 => BCnEncoder.Shared.CompressionFormat.Bc7,
            _ => null,
        };
        if (bc != null)
        {
            int blockBytes = bc == BCnEncoder.Shared.CompressionFormat.Bc1WithAlpha || bc == BCnEncoder.Shared.CompressionFormat.Bc4 ? 8 : 16;
            int size = ((w + 3) / 4) * ((h + 3) / 4) * blockBytes;
            if (data.Length < size) return null;
            var mip0 = new byte[size];
            Buffer.BlockCopy(data, 0, mip0, 0, size);
            BCnEncoder.Shared.ColorRgba32[] colors;
            try { colors = new BCnEncoder.Decoder.BcDecoder().DecodeRaw(mip0, w, h, bc.Value); }
            catch when (t.Format == TextureFormat.D3DFMT_BC7) { return Bc7.Decode(mip0, w, h); }
            var px = new byte[w * h * 4];
            for (int i = 0; i < w * h && i < colors.Length; i++)
            {
                px[i * 4] = colors[i].r; px[i * 4 + 1] = colors[i].g; px[i * 4 + 2] = colors[i].b; px[i * 4 + 3] = colors[i].a;
            }
            // BC4/BC5 só têm 1–2 canais: alfa cheio para não sumir.
            if (bc == BCnEncoder.Shared.CompressionFormat.Bc4 || bc == BCnEncoder.Shared.CompressionFormat.Bc5)
                for (int i = 3; i < px.Length; i += 4) px[i] = 255;
            return px;
        }
        // Sem compressão: linha a linha respeitando o stride real.
        int stride = t.Stride > 0 ? t.Stride : w * 4;
        switch (t.Format)
        {
            case TextureFormat.D3DFMT_A8R8G8B8:
            case TextureFormat.D3DFMT_X8R8G8B8:
            case TextureFormat.D3DFMT_A8B8G8R8:
            {
                if (data.Length < stride * (h - 1) + w * 4) return null;
                var px = new byte[w * h * 4];
                bool bgra = t.Format != TextureFormat.D3DFMT_A8B8G8R8;
                for (int y = 0; y < h; y++)
                    for (int x = 0; x < w; x++)
                    {
                        int s = y * stride + x * 4, d = (y * w + x) * 4;
                        px[d] = data[s + (bgra ? 2 : 0)]; px[d + 1] = data[s + 1]; px[d + 2] = data[s + (bgra ? 0 : 2)];
                        px[d + 3] = t.Format == TextureFormat.D3DFMT_X8R8G8B8 ? (byte)255 : data[s + 3];
                    }
                return px;
            }
            default:
            {
                // L8, A8, A1R5G5B5: o CodeWalker devolve BGRA.
                var px = DDSIO.GetPixels(t, 0);
                if (px == null || px.Length < w * h * 4) return null;
                if (t.Format != TextureFormat.D3DFMT_A8)
                    for (int i = 0; i < w * h * 4; i += 4) (px[i], px[i + 2]) = (px[i + 2], px[i]);
                return px;
            }
        }
    }

    /// RGB todo zerado = leitura falhou (não salva PNG preto).
    static bool IsBlank(byte[] px)
    {
        for (int i = 0; i < px.Length; i += 4) if (px[i] != 0 || px[i + 1] != 0 || px[i + 2] != 0) return false;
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

    /// Plano auxiliar: até 4 vértices ou 2 triângulos e caixa quase sem espessura num eixo.
    public static bool IsAuxPlane(DrawableGeometry g)
    {
        var vd = g?.VertexData;
        var idx = g?.IndexBuffer?.Indices;
        if (vd == null || idx == null) return false;
        if (vd.VertexCount > 4 && idx.Length / 3 > 2) return false;
        // Buffer de vértice menor que VertexCount × Stride (export do Sollumz/Blender com dados cortados) estourava
        // o GetVector3 com IndexOutOfRange; geometria assim não é tratada como plano auxiliar.
        if (vd.VertexBytes == null || vd.VertexStride <= 0 || vd.VertexBytes.Length < (long)vd.VertexCount * vd.VertexStride) return false;
        float[] min = { float.MaxValue, float.MaxValue, float.MaxValue }, max = { float.MinValue, float.MinValue, float.MinValue };
        for (int v = 0; v < vd.VertexCount; v++)
        {
            var p = vd.GetVector3(v, (int)VertexSemantics.Position);
            float[] c = { p.X, p.Y, p.Z };
            for (int k = 0; k < 3; k++) { if (c[k] < min[k]) min[k] = c[k]; if (c[k] > max[k]) max[k] = c[k]; }
        }
        float sx = max[0] - min[0], sy = max[1] - min[1], sz = max[2] - min[2];
        float big = Math.Max(sx, Math.Max(sy, sz)), small = Math.Min(sx, Math.Min(sy, sz));
        return big > 0 && small <= big * 0.02f;
    }

    public bool AddGeometry(DrawableGeometry g, string name = null, object extras = null, SharpDX.Matrix? xf = null)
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
        // UV1 (TexCoord1): canal de livery dos carros do GTA.
        float[] uv1 = Has(VertexSemantics.TexCoord1) ? new float[n * 2] : null;
        var uv1Type = uv1 != null ? info.GetComponentType((int)VertexSemantics.TexCoord1) : VertexComponentType.Nothing;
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
            // Peça presa a um osso (carros): posição local do osso → espaço do modelo.
            if (xf.HasValue) p = SharpDX.Vector3.TransformCoordinate(p, xf.Value);
            // GTA: Z para cima, Y para frente. glTF: Y para cima, Z para a câmera.
            pos[v * 3] = p.X; pos[v * 3 + 1] = p.Z; pos[v * 3 + 2] = -p.Y;
            if (nor != null)
            {
                SharpDX.Vector3 q = norType == VertexComponentType.Float3 ? vd.GetVector3(v, (int)VertexSemantics.Normal) : new SharpDX.Vector3(0, 0, 1);
                if (xf.HasValue) q = SharpDX.Vector3.Normalize(SharpDX.Vector3.TransformNormal(q, xf.Value));
                nor[v * 3] = q.X; nor[v * 3 + 1] = q.Z; nor[v * 3 + 2] = -q.Y;
            }
            if (uv != null)
            {
                if (uvType == VertexComponentType.Half2) { var h = vd.GetHalf2(v, (int)VertexSemantics.TexCoord0); uv[v * 2] = h.X; uv[v * 2 + 1] = h.Y; }
                else if (uvType == VertexComponentType.Float2) { var f = vd.GetVector2(v, (int)VertexSemantics.TexCoord0); uv[v * 2] = f.X; uv[v * 2 + 1] = f.Y; }
            }
            if (uv1 != null)
            {
                if (uv1Type == VertexComponentType.Half2) { var h = vd.GetHalf2(v, (int)VertexSemantics.TexCoord1); uv1[v * 2] = h.X; uv1[v * 2 + 1] = h.Y; }
                else if (uv1Type == VertexComponentType.Float2) { var f = vd.GetVector2(v, (int)VertexSemantics.TexCoord1); uv1[v * 2] = f.X; uv1[v * 2 + 1] = f.Y; }
            }
        }
        var attrs = new Dictionary<string, int> { ["POSITION"] = Accessor(pos, 3, "VEC3", true) };
        if (nor != null && norType == VertexComponentType.Float3) attrs["NORMAL"] = Accessor(nor, 3, "VEC3", false);
        if (uv != null && (uvType == VertexComponentType.Half2 || uvType == VertexComponentType.Float2)) attrs["TEXCOORD_0"] = Accessor(uv, 2, "VEC2", false);
        if (uv1 != null && (uv1Type == VertexComponentType.Half2 || uv1Type == VertexComponentType.Float2)) attrs["TEXCOORD_1"] = Accessor(uv1, 2, "VEC2", false);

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
        if (name != null) nodes.Add(new { mesh = meshes.Count - 1, name, extras = extras ?? new { } });
        else nodes.Add(new { mesh = meshes.Count - 1 });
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
