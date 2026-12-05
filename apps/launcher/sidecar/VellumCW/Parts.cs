// Partes animadas da arma: separa malhas do .ydr da arma em .ydr próprios (mesma origem da arma) para o
// client.lua girar/mover como objeto. O jogo não mexe numa malha do modelo sem osso; separada, ela vira prop.
// Entrada: { cmd:"ydrparts", file, out, parts:[{ name, center:[x,y,z], size:[x,y,z], verts }], keep:bool }
//   keep=true  → só as malhas pedidas ficam (LODs menores saem): o .ydr da parte.
//   keep=false → as malhas pedidas saem do LOD principal: o .ydr da arma sem as partes.
// Acha a malha pelo nome malha_N (o glb do .ydr que o launcher mostra: mesmo LOD, mesmo filtro do Convert.Model)
// ou, se a prévia veio de outro arquivo (glb/fbx), pela caixa nos eixos do GTA (centro e tamanho) e vértices.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

static class Parts
{
    static float F(JsonNode a, int i) => (float)(double)a[i];

    /// Malha mais parecida com a caixa pedida (centro perto, tamanho parecido; vértices iguais desempatam).
    static DrawableGeometry Match(List<DrawableGeometry> geos, JsonNode w)
    {
        var c = w["center"]; var sz = w["size"];
        if (c == null || sz == null) return null;
        var center = new SharpDX.Vector3(F(c, 0), F(c, 1), F(c, 2));
        var size = new SharpDX.Vector3(F(sz, 0), F(sz, 1), F(sz, 2));
        int verts = (int?)w["verts"] ?? 0;
        float diag = Math.Max(0.01f, size.Length());
        DrawableGeometry best = null; float bestScore = float.MaxValue;
        foreach (var g in geos)
        {
            var mn = new SharpDX.Vector3(g.AABB.Min.X, g.AABB.Min.Y, g.AABB.Min.Z);
            var mx = new SharpDX.Vector3(g.AABB.Max.X, g.AABB.Max.Y, g.AABB.Max.Z);
            var gc = (mn + mx) * 0.5f;
            var gs = mx - mn;
            float dist = SharpDX.Vector3.Distance(gc, center);
            float dsize = SharpDX.Vector3.Distance(gs, size);
            if (dist > Math.Max(0.01f, diag * 0.25f) || dsize > Math.Max(0.01f, diag * 0.35f)) continue;
            float score = dist + dsize + (verts > 0 && g.VerticesCount == verts ? 0 : diag * 0.05f);
            if (score < bestScore) { bestScore = score; best = g; }
        }
        return best;
    }

    public static object Split(JsonNode req)
    {
        var file = (string)req["file"];
        var outFile = (string)req["out"];
        bool keep = (bool?)req["keep"] ?? false;
        var wanted = req["parts"]?.AsArray().Where(x => x != null).ToList() ?? new List<JsonNode>();
        if (wanted.Count == 0) return new { ok = false, error = "nenhuma peça pedida" };
        var data = File.ReadAllBytes(file);
        var ydr = Fail.Step("ler o .ydr da arma", () => Convert.LoadRes<YdrFile>(data));
        var d = ydr?.Drawable;
        if (d?.DrawableModels == null) return new { ok = false, error = $"{Path.GetFileName(file)}: .ydr sem modelo" };
        var lods = d.DrawableModels;
        var models = new[] { lods.High, lods.Med, lods.Low, lods.VLow }.FirstOrDefault(x => x != null && x.Any(m => m?.Geometries?.Length > 0));
        if (models == null) return new { ok = false, error = $"{Path.GetFileName(file)}: sem geometria" };
        // Mesma numeração do Convert.Model (planos auxiliares só saem da conta quando há malha de verdade).
        var all = models.Where(m => m?.Geometries != null).SelectMany(m => m.Geometries.Select(g => (m, g))).Where(x => x.g != null).ToList();
        var real = all.Where(x => !GlbWriter.IsAuxPlane(x.g)).ToList();
        if (real.Count > 0) all = real;
        var named = all.Select((x, i) => (name: $"malha_{i + 1}", x.m, x.g)).ToList();
        var target = new HashSet<DrawableGeometry>();
        foreach (var w in wanted)
        {
            var name = (string)w["name"] ?? "";
            var hit = named.FirstOrDefault(n => n.name == name).g ?? Match(named.Select(n => n.g).ToList(), w);
            if (hit == null)
                return new { ok = false, error = $"{Path.GetFileName(file)}: a peça \"{name}\" não foi achada neste .ydr (nem pelo nome nem pela posição/tamanho). A prévia veio de outro modelo? Abra o .ydr da arma no editor e anime a peça de novo." };
            if (!target.Add(hit)) return new { ok = false, error = $"{Path.GetFileName(file)}: duas peças caíram na mesma malha (\"{name}\")" };
        }
        foreach (var m in models)
        {
            if (m?.Geometries == null) continue;
            var drop = new HashSet<int>();
            for (int i = 0; i < m.Geometries.Length; i++)
            {
                var g = m.Geometries[i];
                bool isPart = g != null && target.Contains(g);
                if (keep ? !isPart : isPart) drop.Add(i);
            }
            VehicleEdit.RemoveGeometries(m, drop);
        }
        // Modelo sem geometria não vai (o jogo não desenha modelo vazio).
        DrawableModel[] Trim(DrawableModel[] a) { var t = a?.Where(m => m?.Geometries?.Length > 0).ToArray(); return t != null && t.Length > 0 ? t : null; }
        if (ReferenceEquals(models, lods.High)) lods.High = Trim(lods.High);
        else if (ReferenceEquals(models, lods.Med)) lods.Med = Trim(lods.Med);
        else if (ReferenceEquals(models, lods.Low)) lods.Low = Trim(lods.Low);
        else lods.VLow = Trim(lods.VLow);
        if (keep)
        {
            // Parte: só o LOD principal (as cópias dos LODs menores teriam a arma inteira).
            if (!ReferenceEquals(models, lods.Med)) lods.Med = null;
            if (!ReferenceEquals(models, lods.Low)) lods.Low = null;
            if (!ReferenceEquals(models, lods.VLow)) lods.VLow = null;
        }
        var bytes = Fail.Step(keep ? "gravar o .ydr da peça" : "gravar o .ydr da arma sem as peças", () => ydr.Save());
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352) return new { ok = false, error = "a gravação do .ydr não gerou RSC7" };
        int left;
        try { left = Fail.Step("reler o .ydr gravado", () => Convert.LoadRes<YdrFile>(bytes))?.Drawable?.DrawableModels?.High?.Sum(m => m?.Geometries?.Length ?? 0) ?? -1; }
        catch (Exception e) { return new { ok = false, error = $"o .ydr gravado não relê: {e.Message}" }; }
        if (left <= 0 && keep) return new { ok = false, error = "a parte saiu sem geometria" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        return new { ok = true, file = outFile, bytes = bytes.Length };
    }
}
