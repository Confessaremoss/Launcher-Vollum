// Edição real do .yft (CodeWalker.Core): remover geometrias em todos os LODs e trocar o material
// físico dos vidros (blindagem). Grava com YftFile.Save(), que refaz o recurso RSC7.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

public static class VehicleEdit
{
    static readonly string[] LodNames = { "High", "Med", "Low", "VLow" };

    static DrawableModel[][] Lods(DrawableBase d)
    {
        var l = d?.DrawableModels;
        return new[] { l?.High, l?.Med, l?.Low, l?.VLow };
    }

    static List<DrawableBase> Drawables(FragType frag)
    {
        var list = new List<DrawableBase>();
        if (frag?.Drawable != null) list.Add(frag.Drawable);
        var arr = frag?.DrawableArray?.data_items;
        if (arr != null) list.AddRange(arr.Where(x => x != null));
        return list;
    }

    /// "extra2/wheel_lf#3.1" → drawable 3 (0 = principal), modelo 3, geometria 1 (base 1).
    static (int d, int m, int g)? ParseName(string name)
    {
        int d = 0;
        var s = name;
        if (s.StartsWith("extra"))
        {
            var slash = s.IndexOf('/');
            if (slash < 0 || !int.TryParse(s.Substring(5, slash - 5), out var e)) return null;
            d = e + 1;
            s = s.Substring(slash + 1);
        }
        var hash = s.LastIndexOf('#');
        if (hash < 0) return null;
        var parts = s.Substring(hash + 1).Split('.');
        if (parts.Length != 2 || !int.TryParse(parts[0], out var m) || !int.TryParse(parts[1], out var g)) return null;
        return (d, m - 1, g - 1);
    }

    static string Sig(DrawableModel m, DrawableGeometry g)
    {
        var tex = g?.Shader?.ParametersList?.Parameters?.Select(p => (p.Data as TextureBase)?.Name?.ToLowerInvariant()).Where(n => n != null).OrderBy(n => n) ?? Enumerable.Empty<string>();
        return $"{m.BoneIndex}|{g?.Shader?.Name.Hash}|{string.Join(",", tex)}";
    }

    static SharpDX.Vector3 Center(DrawableGeometry g) => new((g.AABB.Min.X + g.AABB.Max.X) / 2, (g.AABB.Min.Y + g.AABB.Max.Y) / 2, (g.AABB.Min.Z + g.AABB.Max.Z) / 2);

    /// Tira as geometrias marcadas do modelo, mantendo ShaderMapping e BoundsData coerentes.
    internal static void RemoveGeometries(DrawableModel m, HashSet<int> drop)
    {
        if (m?.Geometries == null || drop.Count == 0) return;
        var keep = Enumerable.Range(0, m.Geometries.Length).Where(i => !drop.Contains(i)).ToArray();
        var oldBounds = m.BoundsData ?? Array.Empty<AABB_s>();
        AABB_s BoundOf(int i) => oldBounds.Length > 1 && i + 1 < oldBounds.Length ? oldBounds[i + 1] : oldBounds.Length > 0 ? oldBounds[0] : new AABB_s();
        m.Geometries = keep.Select(i => m.Geometries[i]).ToArray();
        m.ShaderMapping = keep.Select(i => m.ShaderMapping != null && i < m.ShaderMapping.Length ? m.ShaderMapping[i] : (ushort)0).ToArray();
        if (keep.Length == 0) m.BoundsData = Array.Empty<AABB_s>();
        else if (keep.Length == 1) m.BoundsData = new[] { BoundOf(keep[0]) };
        else m.BoundsData = new[] { oldBounds.Length > 0 ? oldBounds[0] : BoundOf(keep[0]) }.Concat(keep.Select(BoundOf)).ToArray();
    }

    /// Retrato do que o jogo precisa para spawnar o carro: geometrias/vértices por LOD, ossos, física
    /// (filhos, colisão e materiais), janelas de vidro, luzes e cloth. Comparado antes/depois de gravar.
    static string Shape(FragType f)
    {
        var sb = new System.Text.StringBuilder();
        var ds = Drawables(f);
        sb.Append($"drawables={ds.Count};");
        for (int di = 0; di < ds.Count; di++)
        {
            var lods = Lods(ds[di]);
            for (int li = 0; li < lods.Length; li++)
                sb.Append($"d{di}l{li}=").Append(string.Join(",", (lods[li] ?? Array.Empty<DrawableModel>()).Select(m => string.Join("+", m?.Geometries?.Select(g => g?.VerticesCount ?? 0) ?? Array.Empty<ushort>())))).Append(';');
        }
        sb.Append($"bones={f.Drawable?.Skeleton?.Bones?.Items?.Length ?? 0};");
        var lod1 = f.PhysicsLODGroup?.PhysicsLOD1;
        sb.Append($"kids={lod1?.Children?.data_items?.Length ?? 0};");
        var comp = lod1?.Bound as BoundComposite;
        sb.Append($"bounds={comp?.Children?.data_items?.Length ?? 0}:").Append(string.Join(",", comp?.Children?.data_items?.Select(b => b is BoundGeometry g ? $"{g.Materials?.Length ?? 0}/{string.Join(".", g.Materials?.Select(x => (int)(byte)x.Type).Distinct() ?? Array.Empty<int>())}" : b?.GetType().Name ?? "-") ?? Array.Empty<string>())).Append(';');
        sb.Append($"glass={f.GlassWindows?.data_items?.Length ?? 0};vglass={f.VehicleGlassWindows?.ItemCount ?? 0}/{f.VehicleGlassWindows?.TotalLength ?? 0};");
        sb.Append($"lights={f.LightAttributes?.data_items?.Length ?? 0};cloths={f.Cloths?.data_items?.Length ?? 0};");
        return sb.ToString();
    }

    /// Estrutura para o editor: geometrias por LOD e filhos da física (vidros e colisões).
    public static object Info(string file)
    {
        var original = File.ReadAllBytes(file);
        var yft = Convert.LoadRes<YftFile>(original);
        var frag = yft?.Fragment;
        if (frag == null) return new { ok = false, error = $"{Path.GetFileName(file)}: .yft sem fragmento" };
        var bones = frag.Drawable?.Skeleton?.Bones?.Items ?? Array.Empty<Bone>();
        var byTag = bones.Where(b => b != null).GroupBy(b => b.Tag).ToDictionary(g => g.Key, g => g.First().Name);
        var lods = Drawables(frag).Select((d, di) => Lods(d).Select((l, li) => new { drawable = di, lod = LodNames[li], models = l?.Length ?? 0, geometries = l?.Sum(m => m?.Geometries?.Length ?? 0) ?? 0 })).SelectMany(x => x).Where(x => x.models > 0).ToArray();
        var lod1 = frag.PhysicsLODGroup?.PhysicsLOD1;
        var kids = lod1?.Children?.data_items ?? Array.Empty<FragPhysTypeChild>();
        var comp = lod1?.Bound as BoundComposite;
        var physics = new List<object>();
        for (int i = 0; i < kids.Length; i++)
        {
            var b = comp?.Children?.data_items != null && i < comp.Children.data_items.Length ? comp.Children.data_items[i] : null;
            var bone = kids[i] != null && byTag.TryGetValue(kids[i].BoneTag, out var n) ? n : $"tag_{kids[i]?.BoneTag}";
            var mats = (b as BoundGeometry)?.Materials?.Take(Math.Max(1, (int)((b as BoundGeometry)?.MaterialsCount ?? 0))).Select(x => (int)(byte)x.Type).Distinct().ToArray() ?? Array.Empty<int>();
            physics.Add(new { child = i, bone, bound = b?.GetType().Name ?? "nenhum", materials = mats });
        }
        // Ossos (extras, luzes...) com a posição no espaço do carro, já em Y-up como o .glb.
        var abs = Convert.BoneMatrices(frag.Drawable?.Skeleton);
        var boneList = bones.Select((b, i) => b == null ? null : (object)new
        {
            index = i,
            name = b.Name ?? $"bone_{i}",
            parent = (int)b.ParentIndex,
            pos = i < abs.Length ? new[] { abs[i].M41, abs[i].M43, -abs[i].M42 } : new[] { 0f, 0f, 0f },
        }).Where(x => x != null).ToArray();
        return new { ok = true, lods, physics, bones = boneList };
    }

    /// Aplica remoções (nomes do glb, LOD High) e materiais de vidro; grava em out.
    public static object Edit(JsonNode req)
    {
        var file = (string)req["file"];
        var outFile = (string)req["out"];
        var original = File.ReadAllBytes(file);
        var yft = Convert.LoadRes<YftFile>(original);
        var frag = yft?.Fragment;
        if (frag == null) return new { ok = false, error = $"{Path.GetFileName(file)}: .yft sem fragmento" };
        var drawables = Drawables(frag);
        int removed = 0, glass = 0;
        // _hi.yft: os nomes (e os filhos da física) vêm do .yft principal ("ref"); aqui casa por
        // osso + shader + texturas + centro em todos os LODs, e os vidros pelo osso (BoneTag).
        var refFile = (string)req["ref"];
        var refFrag = refFile != null ? Convert.LoadRes<YftFile>(File.ReadAllBytes(refFile))?.Fragment : frag;
        if (refFrag == null) return new { ok = false, error = $"{Path.GetFileName(refFile)}: .yft de referência sem fragmento" };
        bool byRef = refFile != null;
        var refDrawables = Drawables(refFrag);

        // Remoção: a geometria marcada no High e as equivalentes (mesmo osso, shader e texturas,
        // centro perto) nos LODs Med, Low e VLow.
        var names = req["remove"]?.AsArray().Select(x => (string)x).ToArray() ?? Array.Empty<string>();
        var picked = new List<(int d, string sig, SharpDX.Vector3 c, float tol, int m, int g)>();
        foreach (var name in names)
        {
            var p = ParseName(name);
            if (p == null || p.Value.d >= refDrawables.Count) continue;
            var high = refDrawables[p.Value.d].DrawableModels?.High;
            if (high == null || p.Value.m < 0 || p.Value.m >= high.Length) continue;
            var model = high[p.Value.m];
            if (model?.Geometries == null || p.Value.g < 0 || p.Value.g >= model.Geometries.Length) continue;
            var geo = model.Geometries[p.Value.g];
            var size = (geo.AABB.Max - geo.AABB.Min);
            var tol = Math.Max(0.05f, new SharpDX.Vector3(size.X, size.Y, size.Z).Length() * 0.5f);
            picked.Add((p.Value.d, Sig(model, geo), Center(geo), tol, p.Value.m, p.Value.g));
        }
        for (int di = 0; di < drawables.Count; di++)
        {
            var lods = Lods(drawables[di]);
            for (int li = 0; li < lods.Length; li++)
            {
                var models = lods[li];
                if (models == null) continue;
                for (int mi = 0; mi < models.Length; mi++)
                {
                    var m = models[mi];
                    if (m?.Geometries == null) continue;
                    var drop = new HashSet<int>();
                    for (int gi = 0; gi < m.Geometries.Length; gi++)
                    {
                        var g = m.Geometries[gi];
                        if (g == null) continue;
                        foreach (var p in picked.Where(x => x.d == di))
                        {
                            bool exact = !byRef && li == 0 && p.m == mi && p.g == gi;
                            if (exact || ((li > 0 || byRef) && Sig(m, g) == p.sig && SharpDX.Vector3.Distance(Center(g), p.c) <= p.tol)) { drop.Add(gi); break; }
                        }
                    }
                    removed += drop.Count;
                    RemoveGeometries(m, drop);
                }
            }
        }

        // Blindagem: material físico da colisão do vidro (120 fraco, 121 médio, 122 forte, 123 à prova de bala).
        var comp = frag.PhysicsLODGroup?.PhysicsLOD1?.Bound as BoundComposite;
        var kids = frag.PhysicsLODGroup?.PhysicsLOD1?.Children?.data_items ?? Array.Empty<FragPhysTypeChild>();
        var refKids = refFrag.PhysicsLODGroup?.PhysicsLOD1?.Children?.data_items ?? Array.Empty<FragPhysTypeChild>();
        var patches = new List<(ulong ptr, int count, byte mat)>();
        foreach (var item in req["glass"]?.AsArray() ?? new JsonArray())
        {
            int child = (int)item["child"];
            if (byRef)
            {
                if (child < 0 || child >= refKids.Length || refKids[child] == null) continue;
                var tag = refKids[child].BoneTag;
                child = Array.FindIndex(kids, k => k != null && k.BoneTag == tag);
            }
            byte mat = (byte)(int)item["material"];
            var b = comp?.Children?.data_items != null && child >= 0 && child < comp.Children.data_items.Length ? comp.Children.data_items[child] as BoundGeometry : null;
            if (b?.Materials == null) continue;
            patches.Add((b.MaterialsPointer, b.Materials.Length, mat));
            for (int k = 0; k < b.Materials.Length; k++)
            {
                var x = b.Materials[k];
                x.Type = mat;
                b.Materials[k] = x;
            }
            glass++;
        }

        var expected = Shape(frag);
        // Só blindagem (nada removido): troca o byte do material no próprio arquivo, sem regravar o .yft pelo
        // CodeWalker. O resto do recurso sai byte a byte igual ao original (o mesmo que já spawnava).
        var bytes = names.Length == 0 && removed == 0 ? PatchMaterials(original, patches) : yft.Save();
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352)
            return new { ok = false, error = "a gravação do .yft não gerou um recurso RSC7 válido" };
        // Fail-closed: relê o que foi gravado e compara com o que foi editado na memória. Se a regravação
        // perdeu ou mudou qualquer parte que o jogo usa para spawnar (LOD, vértices, ossos, física, vidros,
        // luzes), o arquivo NÃO sai: o carro não puxaria no jogo.
        string got;
        try
        {
            var check = Convert.LoadRes<YftFile>(bytes)?.Fragment;
            if (check?.Drawable == null) throw new Exception("sem drawable");
            got = Shape(check);
        }
        catch (Exception e) { return new { ok = false, error = $"o .yft gravado não relê: {e.Message}" }; }
        if (got != expected)
        {
            var a = expected.Split(';'); var b = got.Split(';');
            var diff = a.Zip(b, (x, y) => x == y ? null : $"{x} → {y}").FirstOrDefault(x => x != null) ?? $"{a.Length} → {b.Length} partes";
            return new { ok = false, error = $"{Path.GetFileName(file)}: o CodeWalker regravou o .yft diferente do editado ({diff}). Exporte sem essa blindagem/remoção e mande o .yft para o suporte." };
        }
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        return new { ok = true, file = outFile, removed, glass, bytes = bytes.Length, inPlace = names.Length == 0 && removed == 0 };
    }

    /// RSC7: cabeçalho de 16 bytes + dados comprimidos (sistema + gráfico). O material da colisão
    /// (BoundMaterial_s, 8 bytes) tem o tipo no 1º byte; o ponteiro 0x5xxxxxxx é deslocamento na parte de sistema.
    static byte[] PatchMaterials(byte[] original, List<(ulong ptr, int count, byte mat)> patches)
    {
        if (patches.Count == 0) return original;
        var body = new byte[original.Length - 16];
        Buffer.BlockCopy(original, 16, body, 0, body.Length);
        var data = ResourceBuilder.Decompress(body);
        foreach (var (ptr, count, mat) in patches)
        {
            if ((ptr & 0xF0000000UL) != 0x50000000UL) throw new Exception($"material fora da memória de sistema (0x{ptr:X})");
            long at = (long)(ptr & 0x0FFFFFFFUL);
            if (at < 0 || at + count * 8L > data.Length) throw new Exception("ponteiro de material fora do arquivo");
            for (int k = 0; k < count; k++) data[at + k * 8] = mat;
        }
        var packed = ResourceBuilder.Compress(data);
        var outBytes = new byte[16 + packed.Length];
        Buffer.BlockCopy(original, 0, outBytes, 0, 16);
        Buffer.BlockCopy(packed, 0, outBytes, 16, packed.Length);
        return outBytes;
    }
}
