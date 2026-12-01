import { NextResponse } from 'next/server';

// Health check so the frontend can tell the user if AI features are configured
export async function GET() {
  return NextResponse.json({ configured: Boolean(process.env.ILMU_API_KEY) });
}
