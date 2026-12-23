import { Mesh, MeshStandardMaterial, type Object3D } from "three";

/** The village stage's say in it: 1 at full strength. */
export const stageGlow = { value: 1 };

/** 0 by day, 1 in the dark: what searchlight beams and star halos follow. */
export const nightLevel = { value: 0 };

/** How strongly lit windows and lamps shine; shared by every patched material. */
export const glowLevel = { value: 0 };

const patched = new WeakSet<MeshStandardMaterial>();

/**
 * The Polyfork kit paints every window, lamp glass and bulb in one warm vertex
 * colour. Matching it lights them up without extra lights or new textures.
 */
export function addNightGlow(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of materials) {
      if (!(material instanceof MeshStandardMaterial)) continue;
      // Shuttered buildings stay dark.
      if (patched.has(material) || material.userData.unlit) continue;
      patched.add(material);
      const isBulb = material.name === "bulb-glow";
      if (!material.vertexColors && !isBulb) continue;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uGlow = glowLevel;
        shader.fragmentShader = `uniform float uGlow;\n${shader.fragmentShader}`;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          isBulb
            ? `#include <emissivemap_fragment>
            totalEmissiveRadiance *= 0.2 + 1.4 * uGlow;`
            : `#include <emissivemap_fragment>
            #ifdef USE_COLOR
            totalEmissiveRadiance += uGlow * vColor.rgb *
              (1.0 - step(0.06, distance(vColor.rgb, vec3(1.0, 0.863, 0.541))));
            #endif`,
        );
      };
      material.customProgramCacheKey = () => (isBulb ? "bulb" : "window");
      material.needsUpdate = true;
    }
  });
}
