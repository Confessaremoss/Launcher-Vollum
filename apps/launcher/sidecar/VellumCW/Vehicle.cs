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
    static void RemoveGeometries(DrawableModel m, HashSet<int> drop)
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

    /// Estrutura para o editor: geometrias por LOD e filhos da física (vidros e colisões).
    public static object Info(string file)
    {
        var yft = Convert.LoadRes<YftFile>(File.ReadAllBytes(file));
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
        // Ossos (sirenes, extras, luzes...) com a posição no espaço do carro, já em Y-up como o .glb.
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

    static Matrix3_s ToM3(SharpDX.Matrix g, bool transposed) => transposed
        ? new Matrix3_s(new[] { g.M11, g.M21, g.M31, g.M41, g.M12, g.M22, g.M32, g.M42, g.M13, g.M23, g.M33, g.M43 })
        : new Matrix3_s(new[] { g.M11, g.M12, g.M13, g.M41, g.M21, g.M22, g.M23, g.M42, g.M31, g.M32, g.M33, g.M43 });

    static float MaxDiff(float[] a, float[] b, bool translationOnly)
    {
        float d = 0;
        for (int i = 0; i < 12; i++) if (!translationOnly || i % 4 == 3) d = Math.Max(d, Math.Abs(a[i] - b[i]));
        return d;
    }

    /// Move/gira ossos (sirenes): deslocamento em metros no espaço do carro (Z-up do GTA) e rotação em graus.
    /// Atualiza o esqueleto (e as cópias dos extras) e as matrizes do fragmento (BoneTransforms). O formato
    /// dessas matrizes é confirmado comparando com os ossos que não mudaram; se não bater, recusa (nada muda).
    static string MoveBones(FragType frag, JsonArray moves, ref int moved)
    {
        if (moves == null || moves.Count == 0) return null;
        var main = frag.Drawable?.Skeleton;
        var bones = main?.Bones?.Items;
        if (bones == null) return "o .yft não tem esqueleto";
        var req = new List<(string name, SharpDX.Vector3 d, SharpDX.Vector3 r)>();
        foreach (var m in moves)
        {
            var name = ((string)m["name"])?.Trim();
            if (string.IsNullOrEmpty(name)) return "osso sem nome";
            float F(string k) => m[k] == null ? 0f : (float)(double)m[k];
            var d = new SharpDX.Vector3(F("dx"), F("dy"), F("dz"));
            var r = new SharpDX.Vector3(F("rx"), F("ry"), F("rz"));
            if (Math.Abs(d.X) > 5 || Math.Abs(d.Y) > 5 || Math.Abs(d.Z) > 5) return $"{name}: deslocamento acima de 5 m";
            if (Math.Abs(r.X) > 180 || Math.Abs(r.Y) > 180 || Math.Abs(r.Z) > 180) return $"{name}: rotação acima de 180°";
            if (Array.FindIndex(bones, b => b != null && string.Equals(b.Name, name, StringComparison.OrdinalIgnoreCase)) < 0) return $"{name}: osso não existe no .yft";
            req.Add((name, d, r));
        }

        var before = Convert.BoneMatrices(main);
        var affected = new bool[bones.Length];
        bool Under(int i, HashSet<int> roots, int depth) => i >= 0 && i < bones.Length && depth < 256 && (roots.Contains(i) || (bones[i] != null && bones[i].ParentIndex != i && Under(bones[i].ParentIndex, roots, depth + 1)));
        var movedIdx = new HashSet<int>(req.Select(x => Array.FindIndex(bones, b => b != null && string.Equals(b.Name, x.name, StringComparison.OrdinalIgnoreCase))));
        for (int i = 0; i < bones.Length; i++) affected[i] = bones[i] != null && Under(i, movedIdx, 0);

        // Formato das matrizes do fragmento, conferido nos ossos que não mudam.
        var bt = frag.BoneTransforms?.Items;
        int mode = -1; // 0 = linhas, 1 = transposta, 2 = só translação confere
        if (bt != null && bt.Length == bones.Length)
        {
            int n = 0, a = 0, t = 0, tr = 0;
            for (int i = 0; i < bt.Length; i++)
            {
                if (affected[i]) continue;
                n++;
                var cur = bt[i].ToArray();
                if (MaxDiff(cur, ToM3(before[i], false).ToArray(), false) < 2e-3f) a++;
                if (MaxDiff(cur, ToM3(before[i], true).ToArray(), false) < 2e-3f) t++;
                if (MaxDiff(cur, ToM3(before[i], false).ToArray(), true) < 2e-3f) tr++;
            }
            if (n == 0) return "sem ossos de referência para conferir o fragmento";
            mode = a >= n * 0.8 ? 0 : t >= n * 0.8 ? 1 : tr >= n * 0.8 ? 2 : -2;
            if (mode == -2) return "não consegui confirmar o formato das matrizes do fragmento; nenhuma posição foi alterada";
            if (mode == 2 && req.Any(x => x.r != SharpDX.Vector3.Zero)) return "este .yft só permite mover (não girar) os ossos com segurança";
        }

        // Aplica nos esqueletos (o principal e os dos extras, pelo nome do osso).
        var skeletons = new List<Skeleton> { main };
        foreach (var d in frag.DrawableArray?.data_items ?? Array.Empty<FragDrawable>()) if (d?.Skeleton != null && d.Skeleton != main) skeletons.Add(d.Skeleton);
        foreach (var sk in skeletons)
        {
            var items = sk.Bones?.Items;
            if (items == null) continue;
            var abs = Convert.BoneMatrices(sk);
            var oldT = sk.Transformations?.ToArray();
            var oldTi = sk.TransformationsInverted?.ToArray();
            var hit = new bool[items.Length];
            foreach (var (name, d, r) in req)
            {
                int i = Array.FindIndex(items, b => b != null && string.Equals(b.Name, name, StringComparison.OrdinalIgnoreCase));
                if (i < 0) continue;
                var b = items[i];
                int p = b.ParentIndex;
                var parent = p >= 0 && p < abs.Length && p != i ? abs[p] : SharpDX.Matrix.Identity;
                // Deslocamento no espaço do carro → espaço do pai.
                b.Translation += SharpDX.Vector3.TransformNormal(d, SharpDX.Matrix.Invert(parent));
                if (r != SharpDX.Vector3.Zero)
                {
                    const float k = (float)(Math.PI / 180.0);
                    var q = SharpDX.Quaternion.RotationYawPitchRoll(r.Z * k, r.X * k, r.Y * k) * b.Rotation;
                    q.Normalize();
                    b.Rotation = q;
                }
                if (sk == main) moved++;
            }
            for (int i = 0; i < items.Length; i++) hit[i] = items[i] != null && req.Any(x => string.Equals(items[i].Name, x.name, StringComparison.OrdinalIgnoreCase));
            bool Hit(int i, int depth) => i >= 0 && i < items.Length && depth < 256 && (hit[i] || (items[i] != null && items[i].ParentIndex != i && Hit(items[i].ParentIndex, depth + 1)));
            sk.BuildTransformations();
            // Ossos que não mudaram ficam com as matrizes originais, bit a bit.
            for (int i = 0; i < items.Length; i++)
            {
                if (Hit(i, 0)) continue;
                if (oldT != null && sk.Transformations != null && i < oldT.Length && i < sk.Transformations.Length) sk.Transformations[i] = oldT[i];
                if (oldTi != null && sk.TransformationsInverted != null && i < oldTi.Length && i < sk.TransformationsInverted.Length) sk.TransformationsInverted[i] = oldTi[i];
            }
        }

        if (mode >= 0)
        {
            var after = Convert.BoneMatrices(main);
            for (int i = 0; i < bt.Length; i++)
            {
                if (!affected[i]) continue;
                if (mode == 2)
                {
                    var a = bt[i].ToArray();
                    a[3] = after[i].M41; a[7] = after[i].M42; a[11] = after[i].M43;
                    bt[i] = new Matrix3_s(a);
                }
                else bt[i] = ToM3(after[i], mode == 1);
            }
        }
        return null;
    }

    /// Aplica remoções (nomes do glb, LOD High) e materiais de vidro; grava em out.
    public static object Edit(JsonNode req)
    {
        var file = (string)req["file"];
        var outFile = (string)req["out"];
        var yft = Convert.LoadRes<YftFile>(File.ReadAllBytes(file));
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
            for (int k = 0; k < b.Materials.Length; k++)
            {
                var x = b.Materials[k];
                x.Type = mat;
                b.Materials[k] = x;
            }
            glass++;
        }

        // Sirenes: mover/girar ossos (o esqueleto e o fragmento casam pelo nome do osso, também no _hi.yft).
        int moved = 0;
        var boneErr = MoveBones(frag, req["bones"]?.AsArray(), ref moved);
        if (boneErr != null) return new { ok = false, error = boneErr };

        var bytes = yft.Save();
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352)
            return new { ok = false, error = "a gravação do .yft não gerou um recurso RSC7 válido" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        // Confere relendo o que foi gravado.
        try { var check = Convert.LoadRes<YftFile>(bytes); if (check?.Fragment?.Drawable == null) throw new Exception("sem drawable"); }
        catch (Exception e) { return new { ok = false, error = $"o .yft gravado não relê: {e.Message}" }; }
        return new { ok = true, file = outFile, removed, glass, moved, bytes = bytes.Length };
    }
}
