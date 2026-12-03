import { NextRequest } from 'next/server'
import { handleRenewalCronRequest } from '@/lib/renewal-cron-route'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  return handleRenewalCronRequest(request, 'morning')
}

export async function POST(request: NextRequest) {
  return handleRenewalCronRequest(request, 'morning')
}
