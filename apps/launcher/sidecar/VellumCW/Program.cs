// vellum-cw: sidecar do VELLUM. Fala JSON por linha no stdin/stdout (um pedido, uma resposta).
// Progresso vai no stdout como {"progress":{...}} antes da resposta final {"ok":...}.
// Nada do jogo sai do PC: só lê a instalação do próprio usuário e grava no cache local do app.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

public static class Program
{
    static readonly object Out = new();

    public static void Write(object o)
    {
        lock (Out)
        {
            Console.Out.WriteLine(JsonSerializer.Serialize(o));
            Console.Out.Flush();
        }
    }

    public static int Main(string[] args)
    {
        Console.InputEncoding = System.Text.Encoding.UTF8;
        Console.OutputEncoding = System.Text.Encoding.UTF8;
        if (args.Length > 0 && args[0] == "--selftest") return SelfTest.Run(args.Length > 1 ? args[1] : Environment.GetEnvironmentVariable("VELLUM_FIXTURES"));
        string line;
        while ((line = Console.In.ReadLine()) != null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            JsonNode req;
            try { req = JsonNode.Parse(line); }
            catch (Exception ex) { Write(new { ok = false, error = "json: " + ex.Message }); continue; }
            try
            {
                var cmd = (string)req["cmd"];
                object res = cmd switch
                {
                    "ping" => new { ok = true },
                    "init" => Gta.Init((string)req["gta"]),
                    "scan" => Gta.Scan((string)req["gta"], (string)req["index"]),
                    "raw" => Gta.Raw((string)req["rpf"], (string)req["path"], (string)req["out"]),
                    "model" => Convert.Model((string)req["file"], (string)req["out"]),
                    "textures" => Convert.Textures((string)req["file"], (string)req["out"]),
                    "ymt" => Ymt.Build(req),
                    "vinfo" => VehicleEdit.Info((string)req["file"]),
                    "vedit" => VehicleEdit.Edit(req),
                    "ytdreplace" => YtdEdit.Replace((string)req["file"], (string)req["name"], (string)req["rgba"], (string)req["out"]),
                    "ytdmark" => YtdEdit.Mark((string)req["file"], (string)req["out"]),
                    "ytyp" => Ytyp.Build(req),
                    "ydrbones" => Ytyp.Bones((string)req["file"]),
                    "objydr" => ObjYdr.Build(req),
                    "ydrparts" => Parts.Split(req),
                    "weaponinfo" => Gta.WeaponInfo((string)req["gta"], (string)req["name"]),
                    _ => new { ok = false, error = "comando desconhecido: " + cmd },
                };
                Write(res);
            }
            catch (Exception ex)
            {
                // Sem contexto, "IndexOutOfRangeException" não diz nada: leva comando, arquivo e onde estourou.
                string cmd = null, file = null;
                try { cmd = (string)req["cmd"]; file = (string)req["file"]; } catch { }
                Write(new { ok = false, error = Fail.Describe(ex, cmd, file) });
            }
        }
        return 0;
    }
}

/// Leitura dos .rpf do GTA V com as chaves do próprio GTA5.exe do usuário.
public static class Gta
{
    static bool keysLoaded;
    static bool gen9;
    /// Archives do topo já escaneados (só a estrutura/TOC; os dados ficam no disco).
    static readonly Dictionary<string, RpfFile> Tops = new(StringComparer.OrdinalIgnoreCase);
    static readonly Dictionary<string, RpfFileEntry> Entries = new(StringComparer.OrdinalIgnoreCase);

    public static object Init(string gta)
    {
        if (string.IsNullOrEmpty(gta) || !Directory.Exists(gta)) return new { ok = false, error = "pasta do GTA V não existe" };
        gen9 = File.Exists(Path.Combine(gta, "gta5_enhanced.exe")) && !File.Exists(Path.Combine(gta, "GTA5.exe"));
        var exe = Path.Combine(gta, gen9 ? "gta5_enhanced.exe" : "GTA5.exe");
        if (!File.Exists(exe)) return new { ok = false, error = "não achei GTA5.exe nem gta5_enhanced.exe" };
        GTA5Keys.LoadFromPath(gta.TrimEnd('\\', '/'), gen9, null);
        keysLoaded = GTA5Keys.PC_AES_KEY != null; // gitleaks:allow (só confere se a chave foi lida, não é um segredo)
        return keysLoaded ? new { ok = true, gen9 } : (object)new { ok = false, error = "não foi possível ler as chaves do executável" };
    }

    static IEnumerable<string> TopArchives(string gta)
    {
        foreach (var n in new[] { "x64v.rpf", "x64w.rpf", Path.Combine("update", "update.rpf") })
        {
            var p = Path.Combine(gta, n);
            if (File.Exists(p)) yield return p;
        }
        foreach (var b in new[] { Path.Combine("update", "x64", "dlcpacks"), Path.Combine("x64", "dlcpacks") })
        {
            var d = Path.Combine(gta, b);
            if (!Directory.Exists(d)) continue;
            foreach (var pack in Directory.GetDirectories(d).OrderBy(x => x))
            {
                var p = Path.Combine(pack, "dlc.rpf");
                if (File.Exists(p)) yield return p;
            }
        }
    }

    static string GenderOf(string lower) =>
        lower.Contains("mp_m_freemode_01") ? "mp_m_freemode_01" : lower.Contains("mp_f_freemode_01") ? "mp_f_freemode_01" : null;

    static RpfFile Open(string top, string rel, List<string> errors)
    {
        if (Tops.TryGetValue(top, out var cached)) return cached;
        var rf = new RpfFile(top, rel);
        rf.ScanStructure(null, e => errors?.Add(rel + ": " + e));
        if (rf.LastException != null) throw rf.LastException;
        Tops[top] = rf;
        return rf;
    }

    static void Walk(RpfFile rf, Action<RpfFileEntry> each)
    {
        if (rf.AllEntries != null)
            foreach (var e in rf.AllEntries)
                if (e is RpfFileEntry fe) each(fe);
        if (rf.Children != null)
            foreach (var c in rf.Children) Walk(c, each);
    }

    public static object Scan(string gta, string indexPath)
    {
        if (!keysLoaded) { var r = Init(gta); if (!keysLoaded) return r; }
        var tops = TopArchives(gta).ToList();
        var errors = new List<string>();
        var files = new List<object>();
        int i = 0;
        foreach (var top in tops)
        {
            var rel = Path.GetRelativePath(gta, top).Replace('\\', '/');
            Program.Write(new { progress = new { step = rel, done = i, total = tops.Count, found = files.Count } });
            i++;
            try
            {
                var rf = Open(top, rel, errors);
                Walk(rf, fe =>
                {
                    var lower = fe.Path.Replace('\\', '/').ToLowerInvariant();
                    if (!(lower.EndsWith(".ydd") || lower.EndsWith(".ytd"))) return;
                    var g = GenderOf(lower);
                    if (g == null) return;
                    var parts = lower.Split('/');
                    var pack = parts.Length > 1 ? parts[parts.Length - 2] : g;
                    Entries[top + "|" + lower] = fe;
                    files.Add(new { gender = g, pack, name = parts[parts.Length - 1], rpf = top, path = lower });
                });
            }
            catch (Exception ex) { errors.Add(rel + ": " + ex.Message); }
        }
        Directory.CreateDirectory(Path.GetDirectoryName(indexPath));
        File.WriteAllText(indexPath, JsonSerializer.Serialize(new { version = 3, gen9, files }));
        Program.Write(new { progress = new { step = "pronto", done = tops.Count, total = tops.Count, found = files.Count } });
        return new { ok = true, found = files.Count, archives = tops.Count, errors = errors.Take(200).ToArray() };
    }

    /// Bytes de uma peça (sob demanda): só o arquivo pedido sai do .rpf.
    public static object Raw(string top, string path, string outFile)
    {
        var key = top + "|" + path.ToLowerInvariant();
        if (!Entries.TryGetValue(key, out var fe))
        {
            var gtaDir = FindGtaDir(top);
            if (!keysLoaded && gtaDir != null) Init(gtaDir);
            var rel = gtaDir != null ? Path.GetRelativePath(gtaDir, top).Replace('\\', '/') : Path.GetFileName(top);
            var rf = Open(top, rel, null);
            Walk(rf, e => Entries[top + "|" + e.Path.Replace('\\', '/').ToLowerInvariant()] = e);
            if (!Entries.TryGetValue(key, out fe)) return new { ok = false, error = "arquivo não está no archive" };
        }
        var data = fe.File.ExtractFile(fe);
        if (data == null) return new { ok = false, error = "não foi possível extrair" };
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, data);
        return new { ok = true, file = outFile, bytes = data.Length };
    }

    /// Bloco CWeaponInfo da arma base, lido do weapons.meta da instalação do usuário (update.rpf vence
    /// o common.rpf). O launcher copia dele câmera, mira, offsets de 1ª pessoa, IK e recuo: sem esses
    /// campos o jogo usa zero e a arma fica deslocada na mão e na mira.
    public static object WeaponInfo(string gta, string name)
    {
        if (string.IsNullOrEmpty(name) || !System.Text.RegularExpressions.Regex.IsMatch(name, "^WEAPON_[A-Z0-9_]{1,40}$")) return new { ok = false, error = "arma base inválida" };
        if (!keysLoaded) { var r = Init(gta); if (!keysLoaded) return r; }
        var needle = "<Name>" + name + "</Name>";
        foreach (var rel in new[] { Path.Combine("update", "update.rpf"), "common.rpf" })
        {
            var top = Path.Combine(gta, rel);
            if (!File.Exists(top)) continue;
            RpfFile rf;
            try { rf = Open(top, rel.Replace('\\', '/'), null); } catch (Exception ex) { return new { ok = false, error = rel + ": " + ex.Message }; }
            string found = null;
            Walk(rf, fe =>
            {
                if (found != null) return;
                var lower = fe.Path.Replace('\\', '/').ToLowerInvariant();
                if (!lower.EndsWith(".meta") || !lower.Contains("/data/ai/") || !System.IO.Path.GetFileName(lower).StartsWith("weapon")) return;
                var bytes = fe.File.ExtractFile(fe);
                if (bytes == null) return;
                var text = System.Text.Encoding.UTF8.GetString(bytes);
                var at = text.IndexOf(needle, StringComparison.Ordinal);
                if (at < 0) return;
                var start = text.LastIndexOf("<Item type=\"CWeaponInfo\">", at, StringComparison.Ordinal);
                if (start < 0) return;
                // Fecha no </Item> do mesmo nível (o bloco tem <Item> aninhados).
                int depth = 0, i = start;
                var re = new System.Text.RegularExpressions.Regex("<(/?)Item\\b[^>]*?(/?)>");
                for (var m = re.Match(text, start); m.Success; m = m.NextMatch())
                {
                    if (m.Groups[2].Value == "/") continue;
                    depth += m.Groups[1].Value == "/" ? -1 : 1;
                    if (depth == 0) { i = m.Index + m.Length; break; }
                }
                if (depth == 0 && i > start) found = text.Substring(start, i - start);
            });
            if (found != null) return new { ok = true, xml = found, source = rel.Replace('\\', '/') };
        }
        return new { ok = false, error = $"{name} não está no weapons.meta da instalação" };
    }

    static string FindGtaDir(string top)
    {
        var d = Path.GetDirectoryName(top);
        while (d != null)
        {
            if (File.Exists(Path.Combine(d, "GTA5.exe")) || File.Exists(Path.Combine(d, "gta5_enhanced.exe"))) return d;
            d = Path.GetDirectoryName(d);
        }
        return null;
    }
}
