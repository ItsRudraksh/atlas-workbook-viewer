import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiFetch, atlasApi, getCsrfToken } from '@/lib/atlasApi'

describe('Atlas V4 REST API Client (atlasApi)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('extracts and URL-decodes XSRF-TOKEN cookie cleanly', () => {
    expect(getCsrfToken('foo=bar; XSRF-TOKEN=abc%2B123%3D; theme=dark')).toBe('abc+123=')
    expect(getCsrfToken('XSRF-TOKEN=simple-token')).toBe('simple-token')
    expect(getCsrfToken('other=1')).toBeNull()
    expect(getCsrfToken('')).toBeNull()
  })

  it('sends credentials=include and parses JSON responses cleanly', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: true,
          user: {
            id: 'u-1',
            email: 'rudraksh@sarvbiolabs.com',
            username: 'rudraksh',
            displayName: 'Rudraksh Kapoor',
            role: 'SUPER_ADMIN',
            hierarchyRank: 100,
            active: true,
            permissions: [],
          },
          features: {
            maxTier: 'v4',
            allowUploads: true,
            allowExports: true,
            allowPortfolio: true,
            allowCompetitors: true,
            allowPivot: true,
            allowAudit: true,
            allowReconcile: true,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const me = await atlasApi.getAuthMe()
    expect(me.authenticated).toBe(true)
    expect(me.user?.role).toBe('SUPER_ADMIN')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
      }),
    )
  })

  it('attaches X-XSRF-TOKEN header on mutating requests when cookie is present', async () => {
    vi.stubGlobal('document', { cookie: 'XSRF-TOKEN=csrf-secret-42' })
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await atlasApi.deleteWorkbook('wb-99')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/workbooks/wb-99',
      expect.objectContaining({
        method: 'DELETE',
        credentials: 'include',
        headers: expect.objectContaining({
          'X-XSRF-TOKEN': 'csrf-secret-42',
        }),
      }),
    )
  })

  it('throws structured ApiError on non-2xx JSON error payloads', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: 'Invalid username or password',
          code: 'INVALID_CREDENTIALS',
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid username or password',
    })
  })

  it('supports immediate ServerWorkbook response on uploadWorkbook', async () => {
    const wb = {
      id: 'wb-1',
      originalFilename: 'feb-2026.xlsx',
      displayName: 'Feb 2026 Exports',
      sizeBytes: 1024,
      rowCount: 150,
      sheetCount: 1,
      sheets: [{ name: 'Exports', rowCount: 150 }],
      active: true,
      uploadedByUserId: 'u-1',
      uploadedByName: 'Rudraksh Kapoor',
      uploadedAt: '2026-12-18T10:00:00Z',
      canDelete: true,
    }
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(wb), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const progressEvents: number[] = []
    const file = new File(['hello'], 'feb-2026.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const result = await atlasApi.uploadWorkbook(file, (ev) => {
      progressEvents.push(ev.percent)
    })

    expect(result.id).toBe('wb-1')
    expect(progressEvents).toContain(100)
    expect(ApiError).toBeDefined()
  })
})
