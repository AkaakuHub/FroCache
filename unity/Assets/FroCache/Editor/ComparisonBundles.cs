using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace FroCache
{
    public static class ComparisonBundles
    {
        private const string Input = "Assets/FroCache/BundleInputs";

        public static void Build()
        {
            var target = EditorUserBuildSettings.activeBuildTarget;
            var (platform, importerPlatform, format) = target switch
            {
                BuildTarget.Android => ("android", "Android", TextureImporterFormat.ETC2_RGBA8),
                BuildTarget.iOS => ("ios", "iPhone", TextureImporterFormat.ASTC_6x6),
                _ => throw new InvalidOperationException("Select the Android or iOS build target first.")
            };

            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            var input = Path.Combine(Application.dataPath, "FroCache/BundleInputs");
            var bundles = Directory.GetDirectories(input).OrderBy(path => path, StringComparer.Ordinal)
                .Select(directory => PrepareBundle(directory, platform, importerPlatform, format)).ToArray();
            var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../unity-build/bundles", platform));
            Directory.CreateDirectory(output);
            if (BuildPipeline.BuildAssetBundles(output, bundles,
                    BuildAssetBundleOptions.ChunkBasedCompression | BuildAssetBundleOptions.StrictMode, target) == null)
                throw new InvalidOperationException($"Unity {target} bundle build failed.");
        }

        private static AssetBundleBuild PrepareBundle(string directory, string platform,
            string importerPlatform, TextureImporterFormat format)
        {
            var id = Path.GetFileName(directory);
            var assetDirectory = $"{Input}/{id}";
            var textures = Directory.GetFiles(directory, "*.tga").OrderBy(path => path, StringComparer.Ordinal)
                .Select(path => $"{assetDirectory}/{Path.GetFileName(path)}").ToArray();
            foreach (var path in textures)
            {
                if (AssetImporter.GetAtPath(path) is not TextureImporter importer)
                    throw new InvalidOperationException($"Missing Unity texture: {path}");
                importer.alphaSource = TextureImporterAlphaSource.None;
                importer.mipmapEnabled = true;
                importer.SetPlatformTextureSettings(new TextureImporterPlatformSettings
                {
                    name = importerPlatform,
                    overridden = true,
                    maxTextureSize = 1024,
                    format = format,
                    compressionQuality = 100
                });
                importer.SaveAndReimport();
            }

            return new AssetBundleBuild
            {
                assetBundleName = $"frocache-{platform}-{id}.bundle",
                assetNames = textures.Prepend($"{assetDirectory}/{id}.bytes").ToArray()
            };
        }
    }
}
