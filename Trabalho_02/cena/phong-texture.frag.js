export default /* wgsl */ `
struct Uniforms {
    model: mat4x4f,
    view: mat4x4f,
    projection: mat4x4f,
    normalMatrix: mat4x4f,
    eyePos: vec4f,
    light1Pos: vec4f,
    light1Color: vec4f,
    light2Pos: vec4f,
    light2Color: vec4f,
    material: vec4f, // x: ka, y: kd, z: ks, w: shininess
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(1) @binding(0) var floorSampler: sampler;
@group(1) @binding(1) var floorTexture: texture_2d<f32>;

struct FragIn {
    @location(0) worldPos: vec3f,
    @location(1) worldNormal: vec3f,
    @location(2) uv: vec2f,
};

fn computeLight(
    lightPos: vec3f,
    lightColor: vec3f,
    worldPos: vec3f,
    N: vec3f,
    V: vec3f,
    texColor: vec3f,
    kd: f32,
    ks: f32,
    shininess: f32,
) -> vec3f {
    let L = normalize(lightPos - worldPos);
    let diff = max(dot(N, L), 0.0);
    let R = reflect(-L, N);
    let spec = select(0.0, pow(max(dot(R, V), 0.0), shininess), diff > 0.0);

    return (kd * diff * texColor + ks * spec) * lightColor;
}

@fragment
fn main(in: FragIn) -> @location(0) vec4f {
    let texColor = textureSample(floorTexture, floorSampler, in.uv).rgb;

    let N = normalize(in.worldNormal);
    let V = normalize(u.eyePos.xyz - in.worldPos);

    let ka = u.material.x;
    let kd = u.material.y;
    let ks = u.material.z;
    let shininess = u.material.w;

    let ambient = ka * texColor;
    let l1 = computeLight(
        u.light1Pos.xyz, u.light1Color.rgb,
        in.worldPos, N, V, texColor, kd, ks, shininess,
    );
    let l2 = computeLight(
        u.light2Pos.xyz, u.light2Color.rgb,
        in.worldPos, N, V, texColor, kd, ks, shininess,
    );

    return vec4f(ambient + l1 + l2, 1.0);
}
`;