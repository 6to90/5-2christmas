'use client'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { batches } from './batches'
import type { Item } from './world'

export const MODELS = [
  'tree-star',
  'tree-plain',
  'tree-gifts',
  'gift-square',
  'gift-tall',
  'gift-round',
  'cottage',
  'stall',
  'streetlamp',
  'snowman',
  'sleigh',
  'reindeer',
  'lantern',
  'bench',
  'garland-arch',
  'postbox',
  'signpost',
  'candy-cane',
  'cookie',
  'fence',
  'sack',
  'train',
]
MODELS.forEach((m) => useGLTF.preload(`/models/${m}.glb`))

/** One instance batch per compatible material within each static model. */
export function Instanced({ model, items, cast = false }: { model: string; items: Item[]; cast?: boolean }) {
  const { scene } = useGLTF(`/models/${model}.glb`)
  const meshes = useMemo(() => {
    const parts = batches(scene)
    if (model === 'tree-star') {
      for (const part of parts) {
        if (part.material instanceof THREE.MeshStandardMaterial && part.material.name === 'gold') {
          const lit = part.material.clone()
          lit.emissive.set('#ffb633')
          lit.emissiveIntensity = 1.6
          part.material = lit
        }
      }
    }
    return parts
  }, [scene, model])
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
    const o = new THREE.Object3D(),
      m = new THREE.Matrix4(),
      c = new THREE.Color()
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
  useStaticRange(ref, items, 165)
  return (
    <instancedMesh ref={ref} args={[mesh.geometry, mesh.material, items.length]} castShadow={cast} receiveShadow />
  )
}

// Large shared batches span both districts. Compact only after the camera moves 8m.
export function useStaticRange(ref: React.RefObject<THREE.InstancedMesh>, items: unknown[], distance?: number) {
  const source = useRef<{
    x: number
    z: number
    matrices: THREE.BufferAttribute
    colors?: THREE.BufferAttribute
  } | null>(null)
  useLayoutEffect(() => {
    if (!distance) return
    const m = ref.current
    source.current = {
      x: Infinity,
      z: Infinity,
      matrices: m.instanceMatrix.clone(),
      colors: m.instanceColor?.clone(),
    }
  }, [ref, items, distance])
  useFrame(({ camera }) => {
    const cache = source.current
    if (!cache || !distance) return
    const { x, z } = camera.position
    if ((cache.x - x) ** 2 + (cache.z - z) ** 2 < 64) return
    cache.x = x
    cache.z = z
    const mesh = ref.current
    const data = cache.matrices.array
    let count = 0
    for (let i = 0; i < items.length; i++) {
      if ((data[i * 16 + 12] - x) ** 2 + (data[i * 16 + 14] - z) ** 2 > distance * distance) continue
      mesh.instanceMatrix.copyAt(count, cache.matrices, i)
      if (cache.colors) mesh.instanceColor!.copyAt(count, cache.colors, i)
      count++
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
}
