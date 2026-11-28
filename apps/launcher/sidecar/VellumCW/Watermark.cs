// Marca d'água do plano FREE gravada nos pixels: "VELLUM · FREE VERSION" em diagonal repetida
// (discreta) e uma faixa legível no canto. Fonte bitmap 5x7 própria (sem System.Drawing).
using System;
using System.Collections.Generic;

namespace VellumCW;

public static class Watermark
{
    public const string Text = "VELLUM · FREE VERSION";
    static readonly Dictionary<char, string[]> Font = new()
    {
        ['V'] = new[] { "10001", "10001", "10001", "10001", "10001", "01010", "00100" },
        ['E'] = new[] { "11111", "10000", "10000", "11110", "10000", "10000", "11111" },
        ['L'] = new[] { "10000", "10000", "10000", "10000", "10000", "10000", "11111" },
        ['U'] = new[] { "10001", "10001", "10001", "10001", "10001", "10001", "01110" },
        ['M'] = new[] { "10001", "11011", "10101", "10101", "10001", "10001", "10001" },
        ['F'] = new[] { "11111", "10000", "10000", "11110", "10000", "10000", "10000" },
        ['R'] = new[] { "11110", "10001", "10001", "11110", "10100", "10010", "10001" },
        ['S'] = new[] { "01111", "10000", "10000", "01110", "00001", "00001", "11110" },
        ['I'] = new[] { "01110", "00100", "00100", "00100", "00100", "00100", "01110" },
        ['O'] = new[] { "01110", "10001", "10001", "10001", "10001", "10001", "01110" },
        ['N'] = new[] { "10001", "11001", "10101", "10011", "10001", "10001", "10001" },
        ['·'] = new[] { "00000", "00000", "00000", "00100", "00000", "00000", "00000" },
    };

    /// Bit do texto em coordenadas de fonte (gx em colunas de 6, gy em 0..6).
    static bool Bit(int gx, int gy)
    {
        if (gx < 0 || gy < 0 || gy > 6) return false;
        int ci = gx / 6, col = gx % 6;
        if (ci >= Text.Length || col == 5) return false;
        return Font.TryGetValue(Text[ci], out var g) && g[gy][col] == '1';
    }

    static void Blend(byte[] px, int i, byte r, byte g, byte b, float a)
    {
        px[i] = (byte)(px[i] * (1 - a) + r * a);
        px[i + 1] = (byte)(px[i + 1] * (1 - a) + g * a);
        px[i + 2] = (byte)(px[i + 2] * (1 - a) + b * a);
    }

    /// Carimba RGBA8 (w*h*4) no lugar. O alfa do pixel não muda.
    public static void Stamp(byte[] px, int w, int h)
    {
        if (px == null || w < 16 || h < 16 || px.Length < w * h * 4) return;
        int textW = Text.Length * 6;
        // Diagonal repetida (~30°), ~1/3 da largura por repetição.
        float s = Math.Max(1f, w / 3f / textW);
        float cos = MathF.Cos(-0.52f), sin = MathF.Sin(-0.52f);
        float periodU = (textW + 12) * s, periodV = 7 * s * 5;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                float u = x * cos - y * sin, v = x * sin + y * cos;
                float lu = ((u % periodU) + periodU) % periodU, lv = ((v % periodV) + periodV) % periodV;
                if (Bit((int)(lu / s), (int)(lv / s))) Blend(px, (y * w + x) * 4, 236, 211, 181, 0.22f);
            }
        // Faixa legível no canto inferior esquerdo.
        int bs = Math.Max(1, w / 2 / textW);
        int bw = textW * bs + 4 * bs, bh = 7 * bs + 4 * bs;
        int x0 = Math.Max(0, bs * 2), y0 = Math.Max(0, h - bh - bs * 2);
        for (int y = 0; y < bh && y0 + y < h; y++)
            for (int x = 0; x < bw && x0 + x < w; x++)
            {
                int i = ((y0 + y) * w + x0 + x) * 4;
                bool on = Bit((x - 2 * bs) / bs, (y - 2 * bs) / bs) && x >= 2 * bs && y >= 2 * bs;
                if (on) Blend(px, i, 236, 211, 181, 0.95f);
                else Blend(px, i, 0, 0, 0, 0.55f);
            }
    }
}
