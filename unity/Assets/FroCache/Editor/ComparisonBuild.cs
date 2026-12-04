using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.Build;
using UnityEngine;

namespace FroCache
{
    public static class ComparisonBuild
    {
        public static void BuildWeb() => BuildWebPlayer(preview: false);

        public static void BuildWebPreview() => BuildWebPlayer(preview: true);

        private static void BuildWebPlayer(bool preview)
        {
#if UNITY_WEBGL
            var profile = preview ? "preview" : "release";
            var output = Path.GetFullPath(Path.Combine(Application.dataPath, $"../../unity-build/{profile}/sd-kohaku"));
            Directory.CreateDirectory(output);
            ConfigurePlayer();
            PlayerSettings.preserveFramebufferAlpha = true;
            PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, Il2CppCodeGeneration.OptimizeSize);
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.initialMemorySize = 256;
            PlayerSettings.WebGL.maximumMemorySize = 1024;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            PlayerSettings.WebGL.template = "PROJECT:FroCache";
            var previous = UnityEditor.WebGL.UserBuildSettings.codeOptimization;
            try
            {
                UnityEditor.WebGL.UserBuildSettings.codeOptimization = preview
                    ? UnityEditor.WebGL.WasmCodeOptimization.BuildTimes
                    : UnityEditor.WebGL.WasmCodeOptimization.DiskSize;
                Build(BuildTarget.WebGL, output);
            }
            finally
            {
                UnityEditor.WebGL.UserBuildSettings.codeOptimization = previous;
            }
#else
            throw new InvalidOperationException("Select the WebGL build target first.");
#endif
        }

        public static void BuildLinux()
        {
            var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../unity-build/Linux/FroCache.x86_64"));
            Directory.CreateDirectory(Path.GetDirectoryName(output));
            ConfigurePlayer();
            Build(BuildTarget.StandaloneLinux64, output);
        }

        private static void ConfigurePlayer()
        {
            if (Resources.Load<Shader>("UTS2/Toon_DoubleShadeWithFeather") == null)
                throw new InvalidOperationException("Run bun run assets before building the Unity player.");
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.productName = "FroCache / Unity";
            PlayerSettings.companyName = "FroCache";
            PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed;
            IncludeImportShader();
        }

        public static void BuildAndroid()
        {
            EditorUserBuildSettings.buildAppBundle = false;
            EditorUserBuildSettings.exportAsGoogleAndroidProject = false;
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            BuildMobile(BuildTarget.Android, NamedBuildTarget.Android, "Android/FroCache.apk");
        }

        public static void BuildIOS()
        {
            PlayerSettings.iOS.sdkVersion = iOSSdkVersion.DeviceSDK;
            PlayerSettings.iOS.targetOSVersionString = "15.0";
            BuildMobile(BuildTarget.iOS, NamedBuildTarget.iOS, "iOS");
        }

        private static void BuildMobile(BuildTarget target, NamedBuildTarget namedTarget, string relativeOutput)
        {
            if (EditorUserBuildSettings.activeBuildTarget != target)
                throw new InvalidOperationException($"Select the {target} build target first.");
            var output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../unity-build", relativeOutput));
            Directory.CreateDirectory(Path.GetDirectoryName(output));
            ConfigurePlayer();
            PlayerSettings.SetApplicationIdentifier(namedTarget, "net.akaaku.frocache");
            Build(target, output);
        }

        private static void Build(BuildTarget target, string output)
        {
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { "Assets/FroCache/Scenes/Comparison.unity" },
                locationPathName = output,
                target = target,
                options = BuildOptions.None
            });
            if (report.summary.result != BuildResult.Succeeded)
                throw new InvalidOperationException($"Unity {target} build failed: {report.summary.result}");
        }

        private static void IncludeImportShader()
        {
            const string shaderPath = "Packages/org.khronos.unitygltf/Runtime/Shaders/PbrMetallicRoughness.shader";
            const string variantsPath = "Packages/org.khronos.unitygltf/Runtime/Shaders/VariantCollections/UnityGLTFShaderVariantCollection-BiRP.asset";
            var importShader = AssetDatabase.LoadAssetAtPath<Shader>(shaderPath);
            if (importShader == null)
                throw new InvalidOperationException("UnityGLTF import shader is missing.");
            var variants = AssetDatabase.LoadAssetAtPath<ShaderVariantCollection>(variantsPath);
            var graphics = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
            var serialized = new SerializedObject(graphics[0]);
            var preloaded = serialized.FindProperty("m_PreloadedShaders");
            for (var index = preloaded.arraySize - 1; index >= 0; index--)
            {
                var element = preloaded.GetArrayElementAtIndex(index);
                if (variants == null || element.objectReferenceValue != variants) continue;
                element.objectReferenceValue = null;
                preloaded.DeleteArrayElementAtIndex(index);
            }

            var included = serialized.FindProperty("m_AlwaysIncludedShaders");
            var indexOfShader = 0;
            while (indexOfShader < included.arraySize
                && included.GetArrayElementAtIndex(indexOfShader).objectReferenceValue != importShader)
                indexOfShader++;
            if (indexOfShader == included.arraySize)
                included.GetArrayElementAtIndex(included.arraySize++).objectReferenceValue = importShader;
            serialized.ApplyModifiedPropertiesWithoutUndo();
            AssetDatabase.SaveAssets();
        }
    }
}
