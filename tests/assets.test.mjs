import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Box3, Group, Mesh } from 'three'
import { W } from '../src/world.ts'
import { batches } from '../src/batches.ts'

test('model bounds and triangles survive batching', async () => {
  let before = 0,
    after = 0
  for (const model of Object.keys(W)) {
    const file = await readFile('public/models/' + model + '.glb')
    const { scene } = await new GLTFLoader().parseAsync(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
      '',
    )
    const merged = new Group()
    for (const part of batches(scene)) {
      const mesh = new Mesh(part.geometry, part.material)
      mesh.applyMatrix4(part.matrixWorld)
      merged.add(mesh)
    }
    const vertices = (group) => {
      let count = 0
      group.traverse((m) => {
        if (m.isMesh) count += m.geometry.index?.count ?? m.geometry.attributes.position.count
      })
      return count
    }
    scene.traverse((m) => {
      if (m.isMesh) before++
    })
    after += merged.children.length
    assert.equal(vertices(scene), vertices(merged), model)
    const a = new Box3().setFromObject(scene, true),
      b = new Box3().setFromObject(merged, true)
    assert.ok(a.min.distanceTo(b.min) < 1e-4 && a.max.distanceTo(b.max) < 1e-4, model)
  }
  console.log({ before, after })
  assert.ok(after < before)
})
