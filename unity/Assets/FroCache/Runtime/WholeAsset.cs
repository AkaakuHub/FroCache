using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;
using UnityGLTF;

namespace FroCache
{
    internal static class WholeAsset
    {
        [Serializable]
        private sealed class Manifest
        {
            public string sha256 = null;
            public int size = 0;
            public string url = null;
        }

        internal sealed class Reading
        {
            public GameObject Scene;
            public int Bytes;
            public double TransferBytes;
            public double FetchMs;
            public double VerifyMs;
            public double DecodeMs;
            public string Hash;
        }

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern double FroCacheNetworkStart();
        [DllImport("__Internal")] private static extern double FroCacheTransferSize(string url, double from);
#endif

#if UNITY_WEBGL && !UNITY_EDITOR
        private sealed class BrowserSceneImporter : GLTFSceneImporter
        {
            public BrowserSceneImporter(Stream stream, ImportOptions options) : base(stream, options) { }

            protected override async Task ConstructNode(GLTF.Schema.Node node, int nodeIndex, CancellationToken cancellationToken)
            {
                await Task.Yield();
                await base.ConstructNode(node, nodeIndex, cancellationToken);
            }
        }
#endif

        public static async Task<Reading> Load(
            Uri origin, string id, CancellationToken cancellation, Action<ulong, int> progress)
        {
            using var metadata = UnityWebRequest.Get(new Uri(origin, $"/api/manifest/{id}").AbsoluteUri);
            await Send(metadata, cancellation);
            var manifest = JsonUtility.FromJson<Manifest>(metadata.downloadHandler.text);
            if (manifest == null || manifest.size <= 0 || manifest.sha256 == null
                || manifest.sha256.Length != 64 || manifest.url != $"/api/binary/{id}/{manifest.sha256}")
                throw new InvalidDataException("Invalid asset manifest.");

            var url = new Uri(origin, $"/api/whole/{id}/{manifest.sha256}").AbsoluteUri;
#if UNITY_WEBGL && !UNITY_EDITOR
            var networkStart = FroCacheNetworkStart();
#endif
            var clock = Stopwatch.StartNew();
            byte[] bytes;
            using (var request = UnityWebRequest.Get(url))
            {
                await Send(request, cancellation, bytes => progress(bytes, manifest.size));
                if (request.responseCode != 200)
                    throw new IOException($"Expected HTTP 200, received {request.responseCode}.");
                bytes = request.downloadHandler.data;
            }
            var fetchMs = clock.Elapsed.TotalMilliseconds;
            cancellation.ThrowIfCancellationRequested();
            double transferBytes = -1;
#if UNITY_WEBGL && !UNITY_EDITOR
            transferBytes = FroCacheTransferSize(url, networkStart);
#endif
            clock.Restart();
            using var sha = SHA256.Create();
            var hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
            if (bytes.Length != manifest.size || hash != manifest.sha256)
                throw new InvalidDataException("GLB size or SHA-256 did not match.");
            var verifyMs = clock.Elapsed.TotalMilliseconds;

            clock.Restart();
            using var stream = new MemoryStream(bytes, writable: false);
            var options = new ImportOptions
            {
                AnimationMethod = AnimationMethod.Legacy,
                AnimationLoopTime = true
            };
#if UNITY_WEBGL && !UNITY_EDITOR
            using var importer = new BrowserSceneImporter(stream, options);
#else
            using var importer = new GLTFSceneImporter(stream, options);
#endif
            importer.CustomShaderName = "GLTF/PbrMetallicRoughness";
#if UNITY_WEBGL && !UNITY_EDITOR
            int renderInterval = UnityEngine.Rendering.OnDemandRendering.renderFrameInterval;
            UnityEngine.Rendering.OnDemandRendering.renderFrameInterval = Math.Max(renderInterval, 4);
            try { await importer.LoadSceneAsync(showSceneObj: false, cancellationToken: cancellation); }
            finally { UnityEngine.Rendering.OnDemandRendering.renderFrameInterval = renderInterval; }
#else
            await importer.LoadSceneAsync(showSceneObj: false, cancellationToken: cancellation);
#endif
            try { HomeMaterials.Apply(importer); }
            catch
            {
                UnityEngine.Object.Destroy(importer.LastLoadedScene);
                throw;
            }
            return new Reading
            {
                Scene = importer.LastLoadedScene,
                Bytes = bytes.Length,
                TransferBytes = transferBytes,
                FetchMs = fetchMs,
                VerifyMs = verifyMs,
                DecodeMs = clock.Elapsed.TotalMilliseconds,
                Hash = hash
            };
        }

        private static async Task Send(
            UnityWebRequest request, CancellationToken cancellation, Action<ulong> progress = null)
        {
            request.timeout = 90;
            var operation = request.SendWebRequest();
            while (!operation.isDone)
            {
                if (cancellation.IsCancellationRequested)
                {
                    request.Abort();
                    cancellation.ThrowIfCancellationRequested();
                }
                progress?.Invoke(request.downloadedBytes);
                await Task.Yield();
            }
            cancellation.ThrowIfCancellationRequested();
            progress?.Invoke(request.downloadedBytes);
            if (request.result != UnityWebRequest.Result.Success)
                throw new IOException($"HTTP {request.responseCode}: {request.error}");
        }
    }
}
