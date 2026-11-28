// .ymt da coleção (CPedVariationInfo) montado com o MetaBuilder do CodeWalker.
// Entrada: { cmd:"ymt", dlc:"minhaloja", out:"...ymt", components:[{ comp:11, drawables:[{ textures:3 }] }] }
// comp = índice do componente (0 head, 1 berd, 2 hair, 3 uppr, 4 lowr, 5 hand, 6 feet, 7 teef, 8 accs, 9 task, 10 decl, 11 jbib).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using CodeWalker.GameFiles;

namespace VellumCW;

public static class Ymt
{
    public static object Build(JsonNode req)
    {
        var dlc = (string)req["dlc"];
        var outFile = (string)req["out"];
        var comps = req["components"]?.AsArray() ?? new JsonArray();
        if (string.IsNullOrEmpty(dlc) || string.IsNullOrEmpty(outFile)) return new { ok = false, error = "faltou dlc/out" };

        var byComp = new SortedDictionary<int, List<int>>();
        foreach (var c in comps)
        {
            int comp = (int)c["comp"];
            if (comp < 0 || comp > 11) continue;
            var list = byComp.TryGetValue(comp, out var l) ? l : byComp[comp] = new List<int>();
            foreach (var d in c["drawables"]?.AsArray() ?? new JsonArray())
                list.Add(Math.Clamp((int)d["textures"], 1, 26));
        }
        if (byComp.Count == 0) return new { ok = false, error = "nenhuma peça" };

        var mb = new MetaBuilder();
        var root = mb.EnsureBlock(MetaName.CPedVariationInfo);
        var none = new MetaHash(JenkHash.GenHash("none"));

        var avail = Enumerable.Repeat((byte)255, 12).ToArray();
        var compData = new List<CPVComponentData>();
        var infos = new List<CComponentInfo>();
        int slotIndex = 0;
        foreach (var (comp, drawables) in byComp)
        {
            avail[comp] = (byte)slotIndex++;
            var drawblData = new List<CPVDrawblData>();
            for (int d = 0; d < drawables.Count; d++)
            {
                var tex = Enumerable.Range(0, drawables[d]).Select(_ => new CPVTextureData { texId = 0, distribution = 255 }).ToArray();
                drawblData.Add(new CPVDrawblData
                {
                    propMask = 1,
                    numAlternatives = 0,
                    aTexData = mb.AddItemArrayPtr(MetaName.CPVTextureData, tex),
                    clothData = new CPVDrawblData__CPVClothComponentData { ownsCloth = 0 },
                });
                infos.Add(new CComponentInfo
                {
                    pedXml_audioID = none,
                    pedXml_audioID2 = none,
                    flags = 0,
                    inclusions = 0,
                    exclusions = 0,
                    pedXml_vfxComps = ePedVarComp.PV_COMP_HEAD,
                    pedXml_flags = 0,
                    pedXml_compIdx = (byte)comp,
                    pedXml_drawblIdx = (byte)d,
                });
            }
            compData.Add(new CPVComponentData
            {
                numAvailTex = (byte)Math.Min(255, drawables.Sum()),
                aDrawblData3 = mb.AddItemArrayPtr(MetaName.CPVDrawblData, drawblData.ToArray()),
            });
        }

        var a = new ArrayOfBytes12
        {
            b00 = avail[0], b01 = avail[1], b02 = avail[2], b03 = avail[3], b04 = avail[4], b05 = avail[5],
            b06 = avail[6], b07 = avail[7], b08 = avail[8], b09 = avail[9], b10 = avail[10], b11 = avail[11],
        };
        var info = new CPedVariationInfo
        {
            bHasTexVariations = 1,
            bHasDrawblVariations = 1,
            bHasLowLODs = 0,
            bIsSuperLOD = 0,
            availComp = a,
            aComponentData3 = mb.AddItemArrayPtr(MetaName.CPVComponentData, compData.ToArray()),
            compInfos = mb.AddItemArrayPtr(MetaName.CComponentInfo, infos.ToArray()),
            propInfo = new CPedPropInfo { numAvailProps = 0 },
            dlcName = new MetaHash(JenkHash.GenHash(dlc.ToLowerInvariant())),
        };
        mb.AddItem(MetaName.CPedVariationInfo, info);

        foreach (var n in new[] { MetaName.CPedVariationInfo, MetaName.CPVComponentData, MetaName.CPVDrawblData, MetaName.CPVTextureData,
            MetaName.CPVDrawblData__CPVClothComponentData, MetaName.CComponentInfo, MetaName.CPedPropInfo, MetaName.CPedPropMetaData,
            MetaName.CAnchorProps, MetaName.CPedSelectionSet })
            mb.AddStructureInfo(n);
        mb.AddEnumInfo(MetaName.ePedVarComp);

        var meta = mb.GetMeta(Path.GetFileNameWithoutExtension(outFile));
        var data = ResourceBuilder.Build(meta, 2);
        Directory.CreateDirectory(Path.GetDirectoryName(outFile));
        File.WriteAllBytes(outFile, data);
        return new { ok = true, file = outFile, bytes = data.Length, components = byComp.Count };
    }
}
