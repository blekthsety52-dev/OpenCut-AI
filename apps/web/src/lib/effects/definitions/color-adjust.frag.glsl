precision mediump float;

varying vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_temperature;
uniform float u_tint;
uniform float u_gamma;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_fade;
uniform float u_vignette;

void main() {
    vec4 color = texture2D(u_texture, v_texCoord);
    vec3 rgb = color.rgb;

    // Brightness (-0.5 to 0.5)
    rgb += u_brightness;

    // Contrast (0.2 to 3, 1 = no change)
    rgb = (rgb - 0.5) * u_contrast + 0.5;

    // Saturation (0 = grayscale, 1 = normal, 2 = vivid)
    float gray = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(gray), rgb, u_saturation);

    // Temperature (-1 = cool/blue, 0 = neutral, 1 = warm/orange)
    rgb.r += u_temperature * 0.1;
    rgb.b -= u_temperature * 0.1;

    // Tint (-1 = green, 0 = neutral, 1 = magenta)
    rgb.r += u_tint * 0.05;
    rgb.g -= u_tint * 0.09;
    rgb.b += u_tint * 0.04;

    // Gamma (midtone lift/darken, 1 = no change)
    rgb = pow(max(rgb, vec3(0.0)), vec3(1.0 / max(u_gamma, 0.01)));

    // Split toning: lift/darken shadows and highlights by luma mask
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    float shadowMask = 1.0 - smoothstep(0.0, 0.6, luma);
    float highlightMask = smoothstep(0.35, 1.0, luma);
    rgb += u_shadows * 0.16 * shadowMask;
    rgb += u_highlights * 0.16 * highlightMask;

    // Fade — lift blacks toward a milky wash (film fade)
    if (u_fade > 0.0) {
        float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
        rgb = mix(rgb, vec3(l) * 0.85 + vec3(0.12), u_fade * 0.65);
    }

    // Vignette (0 = none, 1 = strong)
    if (u_vignette > 0.0) {
        vec2 uv = v_texCoord * 2.0 - 1.0;
        float dist = length(uv) * 0.707;
        float vig = 1.0 - smoothstep(1.0 - u_vignette * 0.8, 1.0, dist);
        rgb *= vig;
    }

    rgb = clamp(rgb, 0.0, 1.0);
    gl_FragColor = vec4(rgb, color.a);
}
