// Mensagem de erro com contexto: comando, arquivo (com o nome que o usuário vê) e o método onde a exceção
// estourou (do CodeWalker ou do VELLUM), em vez de só "IndexOutOfRangeException: Index was outside ...".
using System;
using System.IO;
using System.Linq;

namespace VellumCW;

public sealed class StepException : Exception
{
    public StepException(string message, Exception inner) : base(message, inner) { }
}

public static class Fail
{
    /// Etapa nomeada: qualquer exceção vira "<etapa>: <tipo>: <mensagem> (em <método>)".
    public static T Step<T>(string what, Func<T> f)
    {
        try { return f(); }
        catch (StepException) { throw; }
        catch (Exception ex) { throw new StepException($"{what}: {Short(ex)}", ex); }
    }

    public static void Step(string what, Action f) => Step<object>(what, () => { f(); return null; });

    static string Short(Exception ex)
    {
        var at = Where(ex);
        return $"{ex.GetType().Name}: {ex.Message}" + (at != null ? $" (em {at})" : "");
    }

    /// Primeiro método do CodeWalker/VELLUM na pilha (onde de fato estourou).
    public static string Where(Exception ex)
    {
        var lines = (ex.StackTrace ?? "").Split('\n').Select(l => l.Trim()).Where(l => l.StartsWith("at ")).ToArray();
        var hit = lines.FirstOrDefault(l => l.Contains("CodeWalker.") || l.Contains("VellumCW.")) ?? lines.FirstOrDefault();
        if (hit == null) return null;
        hit = hit.Substring(3);
        var paren = hit.IndexOf('(');
        if (paren > 0) hit = hit.Substring(0, paren);
        return hit.Replace("CodeWalker.GameFiles.", "").Replace("VellumCW.", "");
    }

    public static string Describe(Exception ex, string cmd, string file)
    {
        var name = string.IsNullOrEmpty(file) ? null : Path.GetFileName(file);
        var head = string.Join(" · ", new[] { cmd, name }.Where(x => !string.IsNullOrEmpty(x)));
        var body = ex is StepException ? ex.Message : Short(ex);
        return string.IsNullOrEmpty(head) ? body : $"[{head}] {body}";
    }
}
