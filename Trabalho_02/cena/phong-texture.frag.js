export default /* wgsl */ `
struct Uniforms {
    model: mat4x4f,
    view: mat4x4f,
    projection: mat4x4f,
    normalMatrix: mat4x4f,
    lightPos: array<vec4f, 2>,
    lightColor: array<vec4f, 2>,
    ambientColor: vec4f,
    baseColor: vec4f,
    material: vec4f, // x: ka, y: kd, z: ks, w: shininess
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(1) @binding(0) var floorSampler: sampler;
@group(1) @binding(1) var floorTexture: texture_2d<f32>;

struct FragIn {
    @location(0) viewPos: vec3f,
    @location(1) viewNormal: vec3f,
    @location(2) uv: vec2f,
};

@fragment
fn main(in: FragIn) -> @location(0) vec4f {
    let baseColor = textureSample(floorTexture, floorSampler, in.uv).rgb;

    let N = normalize(in.viewNormal);
    let V = normalize(-in.viewPos);

    let ka = u.material.x;
    let kd = u.material.y;
    let ks = u.material.z;
    let shininess = u.material.w;

    var color = ka * u.ambientColor.rgb * baseColor;

    for (var i = 0u; i < 2u; i++) {
        let lightViewPos = (u.view * u.lightPos[i]).xyz;
        let L = normalize(lightViewPos - in.viewPos);
        let diff = max(dot(N, L), 0.0);
        let R = reflect(-L, N);
        let spec = select(0.0, pow(max(dot(R, V), 0.0), shininess), diff > 0.0);

        color += (kd * diff * baseColor + ks * spec) * u.lightColor[i].rgb;
    }

    return vec4f(color, 1.0);
}
`;