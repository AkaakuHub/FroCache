using System;
using UnityEngine;

namespace FroCache
{
    [Serializable]
    internal sealed class HomeStageLayout
    {
        public float[] camera, target;
        public float landscapeFov, portraitFov, idleYawRadiansPerSecond, orbitDamping, avatarSize, unityX, maxFrameSeconds;

        public static HomeStageLayout Load() =>
            JsonUtility.FromJson<HomeStageLayout>(Resources.Load<TextAsset>("HomeStage").text);

        public Vector3 ToUnityPoint(float[] point) => new Vector3(unityX * point[0], point[1], point[2]);

        public float ToUnityYaw(float degrees) => unityX * degrees;

        [Serializable]
        public sealed class Viewport
        {
            public float x, y, width, height, aspect;

            public Rect ToUnityRect() => new Rect(x, 1f - y - height, width, height);
        }
    }
}
