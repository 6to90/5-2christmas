'use client'

import { useEffect, useState } from 'react'
import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  collection,
  getFirestore,
  onSnapshot,
  type DocumentData,
} from 'firebase/firestore'

export type ClassSubmission = {
  nickname: string
  capsuleEvent: string
  capsuleDetail: string
  awardMood: string
  awardReaction: string
  awardHidden: string
  ornament: string
  treeMessage: string
  updatedAt: number
}

const firebaseConfig = {
  apiKey: 'AIzaSyCyca1256IM8h0UsZ9W9asJMk6jJsIBlpw',
  authDomain: 'christmasv3.firebaseapp.com',
  projectId: 'christmasv3',
  storageBucket: 'christmasv3.firebasestorage.app',
  messagingSenderId: '334939118065',
  appId: '1:334939118065:web:90ffe59f1008c3d6740c50',
  measurementId: 'G-KEM3D66EFJ',
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
export const db = getFirestore(app)

export function useClassSubmissions(enabled = true) {
  const [submissions, setSubmissions] = useState<ClassSubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    const unsubscribe = onSnapshot(
      collection(db, 'class2026_submissions'),
      (snapshot) => {
        const next: ClassSubmission[] = []

        snapshot.forEach((documentSnapshot) => {
          const data = documentSnapshot.data() as DocumentData

          next.push({
            nickname: String(data.nickname ?? documentSnapshot.id),
            capsuleEvent: String(data.capsuleEvent ?? ''),
            capsuleDetail: String(data.capsuleDetail ?? ''),
            awardMood: String(data.awardMood ?? ''),
            awardReaction: String(data.awardReaction ?? ''),
            awardHidden: String(data.awardHidden ?? ''),
            ornament: String(data.ornament ?? '⭐'),
            treeMessage: String(data.treeMessage ?? ''),
            updatedAt: Number(data.updatedAt ?? 0),
          })
        })

        next.sort((a, b) => b.updatedAt - a.updatedAt)
        setSubmissions(next)
        setLoading(false)
        setError(null)
      },
      (reason) => {
        setLoading(false)
        setError(reason.message)
      }
    )

    return unsubscribe
  }, [enabled])

  return { submissions, loading, error }
}

export function countVotes(submissions: ClassSubmission[]) {
  const count = (field: 'awardMood' | 'awardReaction' | 'awardHidden') => {
    const totals = new Map<string, number>()

    for (const submission of submissions) {
      const name = submission[field].trim()
      if (name) totals.set(name, (totals.get(name) || 0) + 1)
    }

    return [...totals]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, votes]) => ({ name, votes }))
  }

  return {
    mood: count('awardMood'),
    reaction: count('awardReaction'),
    hidden: count('awardHidden'),
  }
}
