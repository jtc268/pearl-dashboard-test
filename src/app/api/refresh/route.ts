import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';

/**
 * POST /api/refresh
 *
 * Clears the ISR cache for the dashboard data endpoint.
 * This allows for manual cache invalidation when needed.
 */
export async function POST() {
  try {
    // Revalidate the data API route
    revalidatePath('/api/data');

    // Also revalidate the main page if it uses the data
    revalidatePath('/');

    return NextResponse.json({
      success: true,
      message: 'Cache cleared successfully',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error clearing cache:', error);

    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to clear cache',
        details: errorMessage,
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/refresh
 *
 * Alternative GET endpoint for easier testing.
 * In production, prefer POST for cache invalidation operations.
 */
export async function GET() {
  try {
    // Revalidate the data API route
    revalidatePath('/api/data');

    // Also revalidate the main page if it uses the data
    revalidatePath('/');

    return NextResponse.json({
      success: true,
      message: 'Cache cleared successfully',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error clearing cache:', error);

    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to clear cache',
        details: errorMessage,
      },
      { status: 500 }
    );
  }
}
