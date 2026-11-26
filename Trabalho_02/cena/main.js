// Esqueleto inicial do Trabalho 02 (etapa 0 do plano).
// Só confere o ambiente: inicializa o WebGPU, limpa a tela com a cor de fundo
// e verifica se os dois arquivos de entrada carregam. Os módulos da cena
// (ply-loader, half-edge, marching cubes, chão, câmera, shaders) entram aqui
// conforme as etapas do plano forem concluídas.
import WebGPU from '../lib/webgpu.js';

const BACKGROUND = { r: 0.62, g: 0.74, b: 0.86, a: 1 };

async function checkAssets(gpu) {
    const plyResponse = await fetch(new URL('../assets/bun_zipper.ply', import.meta.url));
    if (!plyResponse.ok) {
        throw new Error(`bun_zipper.ply não carregou: HTTP ${plyResponse.status}.`);
    }
    const header = (await plyResponse.text()).split('end_header')[0];
    const vertices = header.match(/element vertex (\d+)/)?.[1];
    const faces = header.match(/element face (\d+)/)?.[1];

    const texture = await gpu.createTextureFromImage(
        new URL('../assets/Tiles074_1K-JPG_Color.jpg', import.meta.url),
    );

    return `PLY: ${vertices} vértices, ${faces} faces · textura: ${texture.width}x${texture.height}`;
}

try {
    const gpu = await WebGPU.createCanvas('#glcanvas', 1024, 768, { clearColor: BACKGROUND });
    const report = await checkAssets(gpu);

    gpu.start();
    gpu.finish();

    document.querySelector('#status').textContent = `Ambiente OK. ${report}`;
} catch (error) {
    console.error(error);
    document.querySelector('#status').textContent = `Erro: ${error.message}`;
}
