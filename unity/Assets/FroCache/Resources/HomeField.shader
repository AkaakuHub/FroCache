Shader "FroCache/HomeField"
{
    Properties
    {
        _Arena ("Arena", Float) = 0
        _Motion ("Motion", Vector) = (0, 0, 0, 0)
    }
    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment field
            #include "UnityCG.cginc"

            float _Arena;
            float4 _Motion;

            float fill(float distance, float radius)
            {
                return 1.0 - smoothstep(radius - 0.7, radius + 0.7, distance);
            }

            float4 field(v2f_img input) : SV_Target
            {
                float2 uv = float2(input.uv.x, 1.0 - input.uv.y);
                float2 size = _ScreenParams.xy;
                float2 px = uv * size;
                float stepSize = max(6.0, min(size.x, size.y) / 100.0);
                float2 grain = px / stepSize;
                float sweep = 0.87 + uv.x * (0.4 - uv.x * (0.4 + 0.77 * uv.x));
                if (_Arena > 0.5)
                {
                    float bend = sin(_Motion.x * 0.48) * 0.045 + _Motion.y * 0.013;
                    sweep = 0.65 * pow(clamp(1.0 - uv.x + bend, 0.0, 1.1), 2.3) - 0.035;
                    grain += float2(-_Motion.y * 0.8, _Motion.x * 2.4);
                }
                float row = floor(grain.y + 0.5);
                grain.x -= (row - floor(row / 2.0) * 2.0) * 0.4;
                float dots = length(frac(grain + 0.5) - 0.5) * stepSize;
                float diagonal = uv.y - sweep;
                float dark = smoothstep(-0.0015, 0.0015, diagonal);
                float radiusLight = min(0.37, max(0.0, 0.73 - uv.x - uv.y * 0.95) * 0.765) * stepSize;
                float radiusDark = min(0.37, max(0.0, uv.x + uv.y - 0.83) * 0.257) * stepSize;
                float3 ink = float3(0.086, 0.086, 0.086);
                float3 paper = float3(0.957, 0.949, 0.922);
                if (_Arena > 0.5)
                {
                    ink = lerp(0.034, ink, _Motion.z);
                    paper = lerp(0.075, 0.985, _Motion.z);
                }
                float3 lightField = lerp(paper, ink, fill(dots, radiusLight) * 0.4 * step(0.45, radiusLight));
                float3 darkField = lerp(ink, paper, fill(dots, radiusDark) * 0.17 * step(0.45, radiusDark));
                float3 color = lerp(lightField, darkField, dark);

                if (_Arena > 0.5)
                {
                    float seam = exp(-abs(diagonal - 0.026) * 300.0);
                    float gap = smoothstep(0.17, 0.22, frac(uv.x * 2.5 - _Motion.x * 0.28));
                    color = lerp(color, float3(1.0, 0.796, 0.275), seam * gap * 0.52);
                    float2 disc = (uv - float2(0.22, 0.23)) * size / (min(size.x, size.y) * 0.067);
                    if (dot(disc, disc) < 2.25)
                    {
                        float r = length(disc);
                        float moon = max(r - 1.0, 0.92 - length(disc - float2(0.43, -0.30)));
                        float hatch = step(0.78, frac((disc.x - disc.y) * 13.0));
                        float shade = smoothstep(0.16, 0.19, disc.y + disc.x * 0.6);
                        float border = smoothstep(0.89, 0.92, r);
                        float ray = smoothstep(0.82, 0.89, abs(cos(atan2(disc.y, disc.x) * 6.0)));
                        ray *= smoothstep(1.16, 1.20, r) * (1.0 - smoothstep(1.38, 1.48, r));
                        float3 edgeInk = lerp(ink, paper, dark);
                        float3 sunFace = lerp(0.96 - shade * (0.13 + 0.46 * hatch), ink, border);
                        float3 moonFace = lerp(0.93 - shade * 0.35 * hatch, ink, smoothstep(-0.12, -0.075, moon));
                        color = lerp(color, edgeInk, ray * _Motion.z);
                        color = lerp(color, moonFace, (1.0 - smoothstep(-0.03, 0.01, moon)) * (1.0 - _Motion.z));
                        color = lerp(color, sunFace, (1.0 - smoothstep(0.98, 1.01, r)) * _Motion.z);
                    }
                    #ifndef UNITY_COLORSPACE_GAMMA
                    color = GammaToLinearSpace(color);
                    #endif
                    return float4(color, 1.0);
                }
                float radius = min(size.x * 0.3, size.y * 0.36);
                float2 offset = (uv - float2(0.55, 0.46)) * size;
                float2 ellipse = mul(float2x2(0.986, -0.169, 0.169, 0.986), offset);
                ellipse.y /= 0.88;
                float distance = length(ellipse);
                float angle = atan2(ellipse.y, ellipse.x);
                color = lerp(color, ink, fill(abs(distance - radius * 1.08), 0.60) * (1.0 - step(-1.88, angle) * (1.0 - step(0.04, angle))));
                float3 disc = lerp(float3(1.0, 0.993, 0.961), float3(0.659, 0.655, 0.631), saturate(0.5 + (ellipse.x + ellipse.y) / (4.0 * radius)));
                float2 shadow = (uv - float2(0.55, 0.74)) * size / float2(radius * 0.39, radius * 0.08);
                disc = lerp(disc, ink, max(0.0, 1.0 - length(shadow)) * 0.45);
                color = lerp(color, disc, fill(distance, radius));
                color = lerp(color, ink, fill(abs(distance - radius), max(1.5, radius * 0.015)));
                float dash = step(0.70, frac((angle + UNITY_PI) * radius * 0.82 / 7.0));
                color = lerp(color, ink, fill(abs(distance - radius * 0.82), 0.65) * dash * 0.4);
                float arc = step(-1.29, angle) * (1.0 - step(-0.38, angle));
                color = lerp(color, float3(1.0, 0.796, 0.275), fill(abs(distance - radius * 1.08), max(2.5, radius * 0.0175)) * arc);
                #ifndef UNITY_COLORSPACE_GAMMA
                color = GammaToLinearSpace(color);
                #endif
                return float4(color, 1.0);
            }
            ENDCG
        }
    }
}
