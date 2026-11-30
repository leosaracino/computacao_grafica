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

struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) viewPos: vec3f,
    @location(1) viewNormal: vec3f,
    @location(2) uv: vec2f,
};

@vertex
fn main(
    @location(0) position: vec4f,
    @location(1) normal: vec4f,
    @location(2) uv: vec4f,
) -> VertexOutput {
    var out: VertexOutput;
    let viewPosition = u.view * u.model * position;
    out.position = u.projection * viewPosition;
    out.viewPos = viewPosition.xyz;
    out.viewNormal = normalize((u.normalMatrix * vec4f(normal.xyz, 0.0)).xyz);
    out.uv = uv.xy;
    return out;
}
`;