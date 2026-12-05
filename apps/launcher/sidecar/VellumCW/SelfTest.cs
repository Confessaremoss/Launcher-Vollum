// Teste de round-trip (ler → editar → salvar → reler) rodado no CI: vellum-cw --selftest [pasta].
// Sem arquivos do jogo no repositório: o .ytd é sintético. Com uma pasta de fixtures (seus .yft/.ytd
// de teste, fora do git), também valida cada um: cabeçalho RSC7, shaders, bounds, texturas.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

public static class SelfTest
{
    static int failures;
    static void Check(bool ok, string what)
    {
        Console.WriteLine($"{(ok ? "ok  " : "FAIL")} {what}");
        if (!ok) failures++;
    }
    static bool Rsc7(byte[] b) => b != null && b.Length >= 16 && BitConverter.ToUInt32(b, 0) == 0x37435352;

    public static int Run(string fixtures)
    {
        var tmp = Path.Combine(Path.GetTempPath(), "vellum-selftest-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tmp);
        try
        {
            Synthetic(tmp);
            SyntheticYtyp(tmp);
            if (!string.IsNullOrEmpty(fixtures) && Directory.Exists(fixtures))
                foreach (var f in Directory.EnumerateFiles(fixtures, "*.*", SearchOption.AllDirectories))
                {
                    var ext = Path.GetExtension(f).ToLowerInvariant();
                    try
                    {
                        if (ext == ".yft") Yft(f, tmp);
                        else if (ext == ".ytd") Ytd(f, tmp);
                    }
                    catch (Exception e) { Check(false, $"{Path.GetFileName(f)}: {e.GetType().Name}: {e.Message}"); }
                }
            else Console.WriteLine("info sem fixtures: só o .ytd sintético (defina VELLUM_FIXTURES com seus .yft/.ytd de teste)");
        }
        finally { try { Directory.Delete(tmp, true); } catch { } }
        Console.WriteLine(failures == 0 ? "selftest: tudo certo" : $"selftest: {failures} falha(s)");
        return failures == 0 ? 0 : 1;
    }

    // .ytyp de pelúcia: gera, relê e confere archetype, textura, clip, flags e caixa.
    static void SyntheticYtyp(string tmp)
    {
        var o = Path.Combine(tmp, "vellum_plush.ytyp");
        var r = Ytyp.Build(JsonNode.Parse($"{{\"name\":\"vellum_plush\",\"clip\":true,\"out\":{System.Text.Json.JsonSerializer.Serialize(o)},\"bbMin\":{{\"x\":-0.6,\"y\":-0.5,\"z\":-0.35}},\"bbMax\":{{\"x\":0.6,\"y\":0.5,\"z\":1.33}}}}"));
        Check(File.Exists(o), $"sintético: .ytyp gerado ({System.Text.Json.JsonSerializer.Serialize(r)})");
        if (!File.Exists(o)) return;
        var b = File.ReadAllBytes(o);
        Check(Rsc7(b) && BitConverter.ToUInt32(b, 4) == 2, "sintético: .ytyp é RSC7 v2");
        var y = Convert.LoadRes<YtypFile>(b);
        var a = y?.AllArchetypes?.FirstOrDefault();
        var h = JenkHash.GenHash("vellum_plush");
        Check(a != null && a.Hash.Hash == h && a.TextureDict.Hash == h && a.ClipDict.Hash == h, "sintético: archetype, textura e clip com o nome do modelo");
        Check(a != null && a._BaseArchetypeDef.flags == 512 && Math.Abs(a.LodDist - 90) < 0.01 && Math.Abs(a.BBMax.Z - 1.33f) < 0.001, "sintético: flags 0x200, lodDist 90, caixa preservada");
        var bad = Ytyp.Build(JsonNode.Parse("{\"name\":\"Nome Ruim\",\"out\":\"x.ytyp\"}"));
        Check(System.Text.Json.JsonSerializer.Serialize(bad).Contains("\"ok\":false"), "sintético: nome inválido é recusado");
    }

    static void Synthetic(string tmp)
    {
        const int w = 256, h = 256;
        var rgba = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = (y * w + x) * 4;
                rgba[i] = (byte)x; rgba[i + 1] = (byte)y; rgba[i + 2] = 128; rgba[i + 3] = (byte)(x < 128 ? 255 : 64);
            }
        var tex = new Texture { Name = "vellum_selftest", NameHash = JenkHash.GenHash("vellum_selftest"), Width = w, Height = h, Depth = 1 };
        Check(YtdEdit.Encode(tex, rgba) == null, "sintético: comprime DXT5 com mipmaps");
        var td = new TextureDictionary();
        td.BuildFromTextureList(new List<Texture> { tex });
        var bytes = new YtdFile { TextureDict = td }.Save();
        Check(Rsc7(bytes), "sintético: .ytd grava como RSC7");
        var back = Convert.LoadRes<YtdFile>(bytes);
        var t = back?.TextureDict?.Textures?.data_items?.FirstOrDefault();
        Check(t != null && t.Name == "vellum_selftest" && t.Width == w && t.Height == h, "sintético: relê nome e tamanho");
        Check(t?.Format == TextureFormat.D3DFMT_DXT5 && t.Levels == 9, $"sintético: DXT5 com 9 mips ({t?.Format}, {t?.Levels})");
        var px = t != null ? Convert.Pixels(t) : null;
        Check(px != null && Math.Abs(px[(10 * w + 200) * 4 + 3] - 64) < 24 && Math.Abs(px[(10 * w + 20) * 4 + 3] - 255) < 8, "sintético: alfa preservado");

        var src = Path.Combine(tmp, "synthetic.ytd");
        File.WriteAllBytes(src, bytes);
        var gray = Enumerable.Repeat((byte)200, w * h * 4).ToArray();
        var raw = Path.Combine(tmp, "gray.rgba");
        File.WriteAllBytes(raw, gray);
        var replaced = Path.Combine(tmp, "replaced.ytd");
        var r = YtdEdit.Replace(src, "vellum_selftest", raw, replaced);
        Check(File.Exists(replaced) && JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(r))?["ok"]?.GetValue<bool>() == true, "sintético: ytdreplace relê");
        var marked = Path.Combine(tmp, "marked.ytd");
        YtdEdit.Mark(replaced, marked);
        var mt = File.Exists(marked) ? Convert.LoadRes<YtdFile>(File.ReadAllBytes(marked))?.TextureDict?.Textures?.data_items?.FirstOrDefault() : null;
        var mpx = mt != null ? Convert.Pixels(mt) : null;
        Check(mpx != null && mt.Levels > 1 && mpx.Where((v, i) => i % 4 != 3 && Math.Abs(v - 200) > 12).Any(), "sintético: marca d'água gravada nos pixels, com mipmaps");
    }

    static void Ytd(string file, string tmp)
    {
        var name = Path.GetFileName(file);
        var data = File.ReadAllBytes(file);
        var ytd = Convert.LoadRes<YtdFile>(data);
        var list = ytd?.TextureDict?.Textures?.data_items;
        Check(list != null && list.Length > 0, $"{name}: lê {list?.Length ?? 0} textura(s)");
        if (list == null) return;
        var saved = ytd.Save();
        Check(Rsc7(saved), $"{name}: grava RSC7");
        var back = Convert.LoadRes<YtdFile>(saved)?.TextureDict?.Textures?.data_items;
        Check(back != null && back.Length == list.Length && back.Zip(list).All(p => p.First.Name == p.Second.Name && p.First.Format == p.Second.Format && p.First.Width == p.Second.Width && p.First.Levels == p.Second.Levels),
            $"{name}: relê as mesmas texturas (nome, formato, tamanho, mips)");
        var src = Path.Combine(tmp, name);
        File.WriteAllBytes(src, data);
        var outFile = Path.Combine(tmp, "marked_" + name);
        YtdEdit.Mark(src, outFile);
        Check(File.Exists(outFile) && Convert.LoadRes<YtdFile>(File.ReadAllBytes(outFile))?.TextureDict?.Textures?.data_items?.Length == list.Length, $"{name}: marca d'água relê");
    }

    static (int geos, int shaders) Count(FragType f)
    {
        var ds = new List<DrawableBase>();
        if (f?.Drawable != null) ds.Add(f.Drawable);
        if (f?.DrawableArray?.data_items != null) ds.AddRange(f.DrawableArray.data_items.Where(x => x != null));
        int geos = ds.Sum(d => new[] { d.DrawableModels?.High, d.DrawableModels?.Med, d.DrawableModels?.Low, d.DrawableModels?.VLow }.Sum(l => l?.Sum(m => m?.Geometries?.Length ?? 0) ?? 0));
        int shaders = ds.Sum(d => d.ShaderGroup?.Shaders?.data_items?.Length ?? 0);
        return (geos, shaders);
    }

    static void Yft(string file, string tmp)
    {
        var name = Path.GetFileName(file);
        var yft = Convert.LoadRes<YftFile>(File.ReadAllBytes(file));
        Check(yft?.Fragment?.Drawable != null, $"{name}: lê o fragmento");
        if (yft?.Fragment == null) return;
        var before = Count(yft.Fragment);
        var kids = yft.Fragment.PhysicsLODGroup?.PhysicsLOD1?.Children?.data_items?.Length ?? 0;
        var bound = yft.Fragment.PhysicsLODGroup?.PhysicsLOD1?.Bound;
        var src = Path.Combine(tmp, name);
        File.Copy(file, src, true);
        var outFile = Path.Combine(tmp, "edit_" + name);
        VehicleEdit.Edit(JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(new { file = src, @out = outFile, remove = Array.Empty<string>(), glass = Array.Empty<object>() })));
        var saved = File.Exists(outFile) ? File.ReadAllBytes(outFile) : null;
        Check(Rsc7(saved), $"{name}: vedit sem mudanças grava RSC7");
        if (saved == null) return;
        var back = Convert.LoadRes<YftFile>(saved)?.Fragment;
        var after = Count(back);
        Check(after == before, $"{name}: mesmas geometrias e shaders ({before.geos}/{before.shaders} → {after.geos}/{after.shaders})");
        Check((back?.PhysicsLODGroup?.PhysicsLOD1?.Children?.data_items?.Length ?? 0) == kids, $"{name}: mesmos filhos de física ({kids})");
        var bb = back?.PhysicsLODGroup?.PhysicsLOD1?.Bound;
        Check(bound == null || (bb != null && SharpDX.Vector3.Distance(bb.BoxMin, bound.BoxMin) < 1e-3f && SharpDX.Vector3.Distance(bb.BoxMax, bound.BoxMax) < 1e-3f), $"{name}: mesmos bounds");
    }
}
