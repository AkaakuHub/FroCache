Shader "FroCache/CourseCel"
{
    Properties
    {
        _Color ("Color", Color) = (1, 1, 1, 1)
        _MainTex ("Albedo", 2D) = "white" {}
        _Accent ("Accent", Range(0, 1)) = 0
        _Cutoff ("Cutoff", Range(0, 1)) = 0.45
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" }
        CGPROGRAM
        #pragma surface surf Cel fullforwardshadows addshadow alphatest:_Cutoff
        fixed4 _Color;
        half _Accent;
        sampler2D _MainTex;

        half4 LightingCel(SurfaceOutput s, half3 lightDir, half atten)
        {
            half tone = dot(s.Normal, lightDir) * 0.5h + 0.5h;
            half band = tone > 0.665h ? 1.0h : tone > 0.333h ? 0.65h : 0.36h;
            return half4(s.Albedo * lerp(_LightColor0.rgb * band * atten + 0.16h, 1.0h, _Accent), 1);
        }

        struct Input { float2 uv_MainTex; };
        void surf(Input IN, inout SurfaceOutput o)
        {
            fixed4 paint = tex2D(_MainTex, IN.uv_MainTex);
            o.Albedo = _Color.rgb * paint.rgb;
            o.Alpha = paint.a;
        }
        ENDCG
    }
    Fallback "Diffuse"
}
