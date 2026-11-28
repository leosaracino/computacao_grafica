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

struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) worldPos: vec3f,
    @location(1) worldNormal: vec3f,
    @location(2) uv: vec2f,
};

@vertex
fn main(
    @location(0) position: vec4f,
    @location(1) normal: vec4f,
    @location(2) uv: vec4f,
) -> VertexOutput {
    var out: VertexOutput;
    let worldPosition = u.model * position;
    out.position = u.projection * u.view * worldPosition;
    out.worldPos = worldPosition.xyz;
    out.worldNormal = (u.normalMatrix * vec4f(normal.xyz, 0.0)).xyz;
    out.uv = uv.xy;
    return out;
}
`;