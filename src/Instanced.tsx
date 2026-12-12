'use client'
import { useGLTF } from '@react-three/drei'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Item } from './world'

export const MODELS = [
  'tree-star', 'tree-plain', 'tree-gifts', 'gift-square', 'gift-tall', 'gift-round', 'cottage', 'stall',
  'streetlamp', 'snowman', 'sleigh', 'reindeer', 'lantern', 'bench',
  'garland-arch', 'postbox', 'signpost', 'candy-cane', 'cookie', 'fence', 'sack', 'train',
]
MODELS.forEach((m) => useGLTF.preload(`/models/${m}.glb`))

/** One InstancedMesh per mesh of the GLB: the whole model type costs a few draw calls. */
export function Instanced({ model, items, cast = false }: { model: string; items: Item[]; cast?: boolean }) {
  const { scene } = useGLTF(`/models/${model}.glb`)
  const meshes = useMemo(() => {
    scene.updateMatrixWorld(true)
    const out: THREE.Mesh[] = []
    scene.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh))
    return out
  }, [scene])
  return (
    <>
      {meshes.map((m) => (
        <Part key={m.uuid} mesh={m} items={items} cast={cast} />
      ))}
    </>
  )
}

function Part({ mesh, items, cast }: { mesh: THREE.Mesh; items: Item[]; cast: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), m = new THREE.Matrix4(), c = new THREE.Color()
    const colored = items.some((i) => i.color)
    items.forEach((it, i) => {
      o.position.set(it.x, it.y ?? 0, it.z)
      o.rotation.set(0, it.yaw ?? 0, 0)
      o.scale.setScalar(it.s ?? 1)
      o.updateMatrix()
      ref.current.setMatrixAt(i, m.multiplyMatrices(o.matrix, mesh.matrixWorld))
      if (colored) ref.current.setColorAt(i, c.set(it.color ?? '#ffffff'))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [items, mesh])
  return <instancedMesh ref={ref} args={[mesh.geometry, mesh.material, items.length]} castShadow={cast} receiveShadow />
}
