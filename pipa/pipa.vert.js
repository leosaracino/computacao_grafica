export default /* wgsl */ `
struct Uniforms {
  model : mat4x4f,
  view : mat4x4f,
  projection : mat4x4f,
};

struct VertexOutput {
  @builtin(position) position : vec4f,
  @location(0) color : vec4f,
};

@group(0) @binding(0) var<uniform> uniforms : Uniforms;

@vertex
fn main(
  @location(0) position : vec4f,
  @location(1) color : vec4f,
) -> VertexOutput {
  var output : VertexOutput;

  // Objeto -> mundo (model) -> câmera (view) -> volume de visão (projection).
  output.position = uniforms.projection * uniforms.view * uniforms.model * position;
  output.color = color;
  return output;
}
`;
