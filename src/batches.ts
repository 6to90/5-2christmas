import { Float32BufferAttribute, Mesh, type Material, type Object3D } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Bake static part transforms once. Leave cached GLTF geometry untouched.
export function batches(scene: Object3D) {
  scene.updateMatrixWorld(true)
  const groups = new Map<Material, Mesh[]>()
  const out: Mesh[] = []
  scene.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return
    if (Array.isArray(mesh.material) || mesh.material.transparent || mesh.matrixWorld.determinant() < 0) {
      out.push(mesh)
      return
    }
    const parts = groups.get(mesh.material)
    if (parts) parts.push(mesh)
    else groups.set(mesh.material, [mesh])
  })
  for (const [material, parts] of groups) {
    if (parts.length === 1) out.push(parts[0])
    else {
      const geometry = mergeGeometries(
        parts.map((part) => {
          const g = part.geometry.clone()
          // Baked positions can exceed the GLB's normalized signed integer range.
          const p = part.geometry.getAttribute('position')
          if (p.normalized) {
            const xyz = new Float32BufferAttribute(new Float32Array(p.count * 3), 3)
            for (let i = 0; i < p.count; i++) xyz.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i))
            g.setAttribute('position', xyz)
          }
          return g.applyMatrix4(part.matrixWorld)
        }),
      )
      if (geometry) out.push(new Mesh(geometry, material))
      else out.push(...parts)
    }
  }
  return out
}
