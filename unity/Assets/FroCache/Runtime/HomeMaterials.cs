using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityGLTF;

namespace FroCache
{
    internal sealed class HomeMaterials : MonoBehaviour
    {
        private readonly List<Material> created = new();

        public static void Apply(GLTFSceneImporter importer)
        {
            if (importer.Root.Materials == null || importer.Root.Materials.Count == 0) return;
            var model = importer.LastLoadedScene;
            var owner = model.AddComponent<HomeMaterials>();
            var replacements = new Dictionary<Material, Material>();
            foreach (var entry in importer.MaterialCache)
            {
                if (entry?.GLTFMaterial?.Extras?["uts2"] is not JObject settings) continue;
                var material = Convert(entry.UnityMaterial, settings);
                owner.created.Add(material);
                replacements.Add(entry.UnityMaterial, material);
                if (entry.UnityMaterialWithVertexColor != null
                    && entry.UnityMaterialWithVertexColor != entry.UnityMaterial)
                    replacements.Add(entry.UnityMaterialWithVertexColor, material);
            }

            foreach (var renderer in model.GetComponentsInChildren<Renderer>(true))
            {
                var materials = renderer.sharedMaterials;
                for (var index = 0; index < materials.Length; index++)
                {
                    var source = materials[index];
                    if (source != null && replacements.TryGetValue(source, out var material))
                        materials[index] = material;
                }
                renderer.sharedMaterials = materials;
            }
        }

        private static Material Convert(Material source, JObject settings)
        {
            var values = (JObject)settings["floats"];
            var shader = Resources.Load<Shader>("UTS2/Toon_DoubleShadeWithFeather");
            if (shader == null || !shader.isSupported)
                throw new InvalidOperationException("Unity-chan Toon Shader 2.0.9 is unavailable.");

            var material = new Material(shader) { name = source.name };
            foreach (var property in values.Properties())
                if (material.HasProperty(property.Name))
                    material.SetFloat(property.Name, (float)property.Value);
            foreach (var property in ((JObject)settings["colors"]).Properties())
            {
                if (!material.HasProperty(property.Name)) continue;
                var color = (JArray)property.Value;
                material.SetColor(property.Name, new Color((float)color[0], (float)color[1],
                    (float)color[2], (float)color[3]));
            }
            material.SetTexture("_MainTex", source.GetTexture("_MainTex"));
            material.SetTexture("_NormalMap", source.GetTexture("_BumpMap"));
            if (!settings.Value<bool>("outline")) material.SetFloat("_Outline_Width", 0);
            material.EnableKeyword("_OUTLINE_NML");
            material.EnableKeyword("_EMISSIVE_SIMPLE");
            return material;
        }

        private void OnDestroy()
        {
            foreach (var material in created) Destroy(material);
        }
    }
}
