// Troca de texturas num .ytd sem estragar as outras: as que o usuário não mexeu ficam com os bytes
// originais (mesmo objeto Texture, mesmo Name/NameHash). Só as trocadas são comprimidas de novo,
// no mesmo tamanho, com a cadeia completa de mipmaps e o formato certo para o alfa.
using System;
using System.IO;
using System.Linq;
using BCnEncoder.Encoder;
using BCnEncoder.Shared;
using CodeWalker.GameFiles;

namespace VellumCW;

public static class YtdEdit
{
    /// Comprime RGBA8 no mesmo tamanho, com mipmaps e formato certo para o alfa; troca os dados da textura.
    internal static string Encode(Texture tex, byte[] rgba)
    {
        int w = tex.Width, h = tex.Height;
        string name = tex.Name ?? "";
        bool alpha = false;
        for (int i = 3; i < rgba.Length; i += 4) if (rgba[i] != 255) { alpha = true; break; }
        bool normal = System.Text.RegularExpressions.Regex.IsMatch(name, @"(_n|_bump|_nrm|normal)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        // BC7 fica BC7; com alfa (ou normal map) nunca DXT1; opaca sem alfa pode ser DXT1.
        TextureFormat fmt = tex.Format == TextureFormat.D3DFMT_BC7 ? TextureFormat.D3DFMT_BC7
            : (alpha || normal || tex.Format == TextureFormat.D3DFMT_DXT5) ? TextureFormat.D3DFMT_DXT5
            : TextureFormat.D3DFMT_DXT1;
        var bc = fmt switch
        {
            TextureFormat.D3DFMT_BC7 => CompressionFormat.Bc7,
            TextureFormat.D3DFMT_DXT5 => CompressionFormat.Bc3,
            _ => CompressionFormat.Bc1,
        };
        var enc = new BcEncoder();
        enc.OutputOptions.GenerateMipMaps = true;
        enc.OutputOptions.Quality = CompressionQuality.Balanced;
        enc.OutputOptions.Format = bc;
        // Ordem dos canais: a entrada é RGBA (vinda do canvas), o BCn grava os blocos no padrão DDS.
        byte[][] mips = enc.EncodeToRawBytes(rgba, w, h, PixelFormat.Rgba32);
        if (mips == null || mips.Length == 0) return "falha ao comprimir a textura";

        int blockBytes = bc == CompressionFormat.Bc1 ? 8 : 16;
        tex.Format = fmt;
        tex.Levels = (byte)mips.Length;
        tex.Stride = (ushort)(Math.Max(1, (w + 3) / 4) * blockBytes);
        tex.Data = new TextureData { FullData = mips.SelectMany(m => m).ToArray() };

        return null;
    }

    /// rgbaFile: pixels RGBA8 crus (width*height*4), já no tamanho da textura original.
    public static object Replace(string file, string name, string rgbaFile, string outFile)
    {
        var ytd = Fail.Step("ler o .ytd", () => Convert.LoadRes<YtdFile>(File.ReadAllBytes(file)));
        var list = ytd?.TextureDict?.Textures?.data_items;
        if (list == null) return new { ok = false, error = "o .ytd não tem texturas" };
        var tex = list.FirstOrDefault(t => string.Equals(t?.Name, name, StringComparison.OrdinalIgnoreCase));
        if (tex == null) return new { ok = false, error = $"textura {name} não existe no .ytd" };
        int w = tex.Width, h = tex.Height;
        var rgba = File.ReadAllBytes(rgbaFile);
        if (rgba.Length != w * h * 4) return new { ok = false, error = $"imagem com tamanho diferente de {w}x{h}" };

        if (w <= 0 || h <= 0 || w > 16384 || h > 16384) return new { ok = false, error = $"textura {name}: tamanho {w}x{h} inválido" };
        var fail = Fail.Step($"comprimir a textura {tex.Name}", () => Encode(tex, rgba));
        if (fail != null) return new { ok = false, error = fail };
        string fmt = tex.Format.ToString().Replace("D3DFMT_", "");
        int levels = tex.Levels;
        var bytes = Fail.Step($"gravar o .ytd com a textura {tex.Name}", () => ytd.Save());
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352)
            return new { ok = false, error = "a gravação do .ytd não gerou um recurso RSC7 válido" };
        var check = Fail.Step("reler o .ytd gravado", () => Convert.LoadRes<YtdFile>(bytes));
        if (check?.TextureDict?.Textures?.data_items?.Length != list.Length) return new { ok = false, error = "o .ytd gravado não relê" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        return new { ok = true, file = outFile, format = fmt, levels };
    }

    static readonly System.Text.RegularExpressions.Regex NotDiffuse = new(@"(_n|_s|_nrm|_bump|_spec|_normal|_mask)$", System.Text.RegularExpressions.RegexOptions.IgnoreCase);

    /// Plano FREE: carimba a marca d'água em todas as texturas de cor do .ytd e regrava com mipmaps.
    public static object Mark(string file, string outFile)
    {
        var ytd = Fail.Step("ler o .ytd", () => Convert.LoadRes<YtdFile>(File.ReadAllBytes(file)));
        var list = ytd?.TextureDict?.Textures?.data_items;
        if (list == null) return new { ok = false, error = "o .ytd não tem texturas" };
        int marked = 0;
        foreach (var tex in list)
        {
            if (tex == null || tex.Width < 64 || tex.Height < 64 || NotDiffuse.IsMatch(tex.Name ?? "")) continue;
            var px = Convert.Pixels(tex);
            if (px == null) continue;
            Watermark.Stamp(px, tex.Width, tex.Height);
            if (Encode(tex, px) == null) marked++;
        }
        var bytes = Fail.Step($"gravar o .ytd com a textura {tex.Name}", () => ytd.Save());
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352)
            return new { ok = false, error = "a gravação do .ytd não gerou um recurso RSC7 válido" };
        var check = Fail.Step("reler o .ytd gravado", () => Convert.LoadRes<YtdFile>(bytes));
        if (check?.TextureDict?.Textures?.data_items?.Length != list.Length) return new { ok = false, error = "o .ytd marcado não relê" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        return new { ok = true, file = outFile, marked };
    }
}
