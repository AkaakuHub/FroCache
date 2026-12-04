using UnityEngine;

namespace FroCache
{
    internal sealed class RunnerSweat
    {
        private readonly Transform[] drops = new Transform[4];
        private readonly Material paint = new Material(Shader.Find("Sprites/Default"))
        {
            color = new Color32(229, 250, 250, 255)
        };

        public RunnerSweat(Transform parent)
        {
            for (int i = 0; i < drops.Length; i++)
            {
                var drop = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                Object.Destroy(drop.GetComponent<Collider>());
                var part = drop.GetComponent<MeshRenderer>();
                part.sharedMaterial = paint;
                part.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                drops[i] = drop.transform;
                drops[i].SetParent(parent, false);
                drop.SetActive(false);
            }
        }

        public float Draw(float elapsed, bool active)
        {
            for (int index = 0; index < drops.Length; index++)
            {
                var drop = drops[index];
                drop.gameObject.SetActive(active);
                if (!active) continue;
                float age = Mathf.Repeat(elapsed * 1.8f + index * 0.25f, 1);
                int side = index % 2 == 0 ? -1 : 1;
                float scale = Mathf.Sin(Mathf.PI * age) * 0.15f;
                drop.localPosition = new Vector3(side * (0.58f + age * 0.62f),
                    1.88f + age * 0.73f - age * age * 1.3f, -0.14f - 0.35f * age);
                drop.localScale = new Vector3(scale * 0.62f, scale * 1.5f, scale * 0.62f);
                drop.localRotation = Quaternion.Euler(0, 0, -side * 30.4f);
            }
            return active ? 0.13f * Mathf.Sin(elapsed * 14) + 0.035f * Mathf.Sin(elapsed * 23) : 0;
        }

        public void Dispose() => Object.Destroy(paint);
    }
}
