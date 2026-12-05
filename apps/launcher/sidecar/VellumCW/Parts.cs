// Partes animadas da arma: separa malhas do .ydr da arma em .ydr próprios (mesma origem da arma) para o
// client.lua girar/mover como objeto. O jogo não mexe numa malha do modelo sem osso; separada, ela vira prop.
// Entrada: { cmd:"ydrparts", file, out, meshes:[ "malha_3", ... ], keep:bool }
//   keep=true  → só as malhas pedidas ficam (LODs menores saem): o .ydr da parte.
//   keep=false → as malhas pedidas saem do LOD principal: o .ydr da arma sem as partes.
// Os nomes malha_N são os mesmos do glb que o launcher mostra (Convert.Model: mesmo LOD, mesmo filtro).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

static class Parts
{
    public static object Split(JsonNode req)
    {
        var file = (string)req["file"];
        var outFile = (string)req["out"];
        bool keep = (bool?)req["keep"] ?? false;
        var wanted = new HashSet<string>(req["meshes"]?.AsArray().Select(x => (string)x) ?? Array.Empty<string>());
        if (wanted.Count == 0) return new { ok = false, error = "nenhuma malha pedida" };
        var data = File.ReadAllBytes(file);
        var ydr = Convert.LoadRes<YdrFile>(data);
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
        var missing = wanted.Where(w => !named.Any(n => n.name == w)).ToList();
        if (missing.Count > 0) return new { ok = false, error = $"{Path.GetFileName(file)}: malha(s) {string.Join(", ", missing)} não existem neste .ydr (a prévia veio de outro arquivo?)" };
        var target = named.Where(n => wanted.Contains(n.name)).Select(n => n.g).ToHashSet();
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
        var bytes = ydr.Save();
        if (bytes == null || bytes.Length < 16 || BitConverter.ToUInt32(bytes, 0) != 0x37435352) return new { ok = false, error = "a gravação do .ydr não gerou RSC7" };
        int left;
        try { left = Convert.LoadRes<YdrFile>(bytes)?.Drawable?.DrawableModels?.High?.Sum(m => m?.Geometries?.Length ?? 0) ?? -1; }
        catch (Exception e) { return new { ok = false, error = $"o .ydr gravado não relê: {e.Message}" }; }
        if (left <= 0 && keep) return new { ok = false, error = "a parte saiu sem geometria" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, bytes);
        return new { ok = true, file = outFile, bytes = bytes.Length };
    }
}
