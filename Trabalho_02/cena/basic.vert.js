export default /* wgsl */ `
struct Uniforms {
    model: mat4x4f,
    view: mat4x4f,
    projection: mat4x4f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) color: vec4f,
};

@vertex
fn main(
    @location(0) position: vec4f,
    @location(1) color: vec4f,
) -> VertexOutput {
    var out: VertexOutput;
    out.position = u.projection * u.view * u.model * position;
    out.color = color;
    return out;
}
`;