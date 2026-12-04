using System;
using System.Collections.Generic;
using UnityEngine;
using Object = UnityEngine.Object;

namespace FroCache
{
    internal sealed class RunnerCourse : IDisposable
    {
        public const float LaneHalfWidth = 0.5f;
        public readonly List<float> Samples = new List<float>();
        private readonly RunnerGame game;
        private readonly Transform root, adjoining;
        private readonly List<Mesh> meshes = new List<Mesh>();
        private readonly List<Material> materials = new List<Material>();
        private readonly Transform sky;

        internal RunnerCourse(RunnerGame game, Transform parent)
        {
            this.game = game;
            root = new GameObject("Course").transform;
            root.SetParent(parent, false);
            float finish = game.Travel(game.duration);
            var cuts = new SortedSet<float> { game.Travel(game.spaceStart), game.Travel(game.spaceEnd), finish };
            for (int index = 0; index * 1.6f < finish; index++) cuts.Add(index * 1.6f);
            Samples.AddRange(cuts);
            var center = new List<Vector3>();
            var outer = new List<Vector3>();
            var edges = new List<Vector3>();
            var dashes = new List<Vector3>();
            for (int lane = -1; lane <= 1; lane++)
            {
                AppendRibbon(lane == 0 ? center : outer, lane, 0, LaneHalfWidth);
                for (int side = -1; side <= 1; side += 2)
                {
                    AppendRibbon(edges, lane, side * 0.465f, 0.016f, false, 0.013f);
                    AppendRibbon(dashes, lane, side * 0.365f, 0.013f, true, 0.017f);
                }
            }
            Surface(center, new Color32(52, 49, 44, 255), "Road center");
            Surface(outer, new Color32(39, 38, 35, 255), "Road sides");
            Surface(edges, new Color32(185, 149, 89, 255), "Road edges");
            Surface(dashes, new Color32(114, 102, 82, 255), "Road dashes");

            adjoining = Object.Instantiate(root.gameObject, parent, false).transform;
            var stars = new List<Vector3>();
            float start = game.Travel(game.spaceStart);
            float end = game.Travel(game.spaceEnd);
            for (int index = 0; index < 220; index++)
            {
                float distance = start - 27 + (index * 101 % 241) / 241f * (end - start + 57);
                float x = -((index * 149 % 223) / 223f * 55 - 27.5f);
                float y = (index * 157 % 211) / 211f * 28 - 14;
                stars.Add(new Vector3(x - 0.06f, y - 0.06f, -distance));
                stars.Add(new Vector3(x, y + 0.06f, -distance));
                stars.Add(new Vector3(x + 0.06f, y - 0.06f, -distance));
            }
            sky = Surface(stars, new Color32(232, 215, 180, 255), "Stars", false);
        }

        private void AppendRibbon(List<Vector3> vertices, int lane, float offset, float width,
            bool broken = false, float height = 0)
        {
            float start = game.Travel(game.spaceStart);
            float end = game.Travel(game.spaceEnd);
            Vector3 Edge(float distance, int side)
            {
                var point = game.Path(distance, lane + offset + side * width);
                return new Vector3(-point.x, point.y + height, point.z - distance);
            }
            for (int index = 1; index < Samples.Count; index++)
            {
                float a = Samples[index - 1], b = Samples[index], mid = (a + b) / 2;
                if ((mid >= start && mid < end) || (broken && index % 4 > 1)) continue;
                var al = Edge(a, -1); var ar = Edge(a, 1); var bl = Edge(b, -1); var br = Edge(b, 1);
                vertices.Add(al); vertices.Add(bl); vertices.Add(ar);
                vertices.Add(ar); vertices.Add(bl); vertices.Add(br);
            }
        }

        private Transform Surface(List<Vector3> vertices, Color32 color, string name, bool lit = true)
        {
            var mesh = new Mesh();
            mesh.SetVertices(vertices);
            mesh.SetIndices(System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Range(0, vertices.Count)), MeshTopology.Triangles, 0);
            if (lit) mesh.RecalculateNormals();
            meshes.Add(mesh);
            var material = new Material(lit ? Resources.Load<Shader>("CourseCel") : Shader.Find("Sprites/Default")) { color = color };
            materials.Add(material);
            var surface = new GameObject(name);
            surface.transform.SetParent(root, false);
            surface.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = surface.AddComponent<MeshRenderer>();
            renderer.sharedMaterial = material;
            renderer.receiveShadows = lit;
            renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return surface.transform;
        }

        public void Draw(float distance, bool floating)
        {
            root.localPosition = new Vector3(0, 0, distance);
            float cycle = game.Travel(game.duration);
            adjoining.localPosition = new Vector3(0, 0, distance + (distance < cycle / 2 ? cycle : -cycle));
            sky.gameObject.SetActive(floating);
        }

        public void Dispose()
        {
            foreach (var mesh in meshes) Object.Destroy(mesh);
            foreach (var material in materials) Object.Destroy(material);
        }
    }
}
