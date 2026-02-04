import { NextResponse } from 'next/server';

// Force dynamic rendering to prevent build-time evaluation
export const dynamic = 'force-dynamic';

// ISR caching - revalidate every 5 minutes
export const revalidate = 300;

// Types for ElevenLabs API
interface ElevenLabsConversation {
  conversation_id: string;
  agent_id: string;
  status: string;
  start_time_unix_secs: number;
  call_duration_secs: number;
  message_count: number;
  call_successful: string;
  call_summary_title?: string;
  metadata?: Record<string, unknown>;
}

interface ElevenLabsResponse {
  conversations: ElevenLabsConversation[];
  has_more: boolean;
  next_cursor?: string;
}

// Types for Calendly API
interface CalendlyInvitee {
  uri: string;
  name: string;
  email: string;
  status: string;
  tracking?: {
    utm_content?: string;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_term?: string;
  };
}

interface CalendlyInviteesResponse {
  collection: CalendlyInvitee[];
  pagination: {
    count: number;
    next_page_token?: string;
  };
}

interface CalendlyEvent {
  uri: string;
  name: string;
  status: string;
  start_time: string;
  end_time: string;
  event_type: string;
  location?: {
    type: string;
    location?: string;
  };
  invitees_counter: {
    total: number;
    active: number;
    limit: number;
  };
  created_at: string;
  updated_at: string;
}

interface CalendlyEventsResponse {
  collection: CalendlyEvent[];
  pagination: {
    count: number;
    next_page_token?: string;
  };
}

// Session type for response
interface CalendlySession {
  name: string;
  time: string;
  utm_content: string | null;
  status: string;
}

// Recent call type for response
interface RecentCall {
  id: string;
  time: string;
  duration: number;
  status: string;
  summary_title: string | null;
}

// Response type
interface DashboardData {
  kai: {
    completed: number;
    completedWithVoicemails: number;
    voicemails: number;
    attempted: number;
    scheduled: number;
    successRate: number;
    avgDuration: number;
    humanRate: number;
  };
  calendly: {
    booked: number;
    fulfilled: number;
    sessions: CalendlySession[];
  };
  total: {
    fulfilled: number;
    okrTarget: number;
    okrDeadline: string;
  };
  recentCalls: RecentCall[];
  dailyCalls: Record<string, number>;
  lastUpdated: string;
}

// Constants
const ELEVENLABS_AGENT_ID = 'agent_0001kbj66fmhevmb2z1k87twr5x0';
const START_TIME_FILTER = 1768953600; // Jan 21, 2026 Unix timestamp
const MAX_PAGINATION_PAGES = 20;
const PAGE_SIZE = 100;

/**
 * Fetch all conversations from ElevenLabs with pagination
 */
async function fetchElevenLabsConversations(): Promise<ElevenLabsConversation[]> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY environment variable is not set');
  }

  const allConversations: ElevenLabsConversation[] = [];
  let cursor: string | undefined = undefined;
  let pageCount = 0;

  do {
    const url = new URL('https://api.elevenlabs.io/v1/convai/conversations');
    url.searchParams.set('agent_id', ELEVENLABS_AGENT_ID);
    url.searchParams.set('page_size', PAGE_SIZE.toString());

    if (cursor) {
      url.searchParams.set('cursor', cursor);
    }

    const response = await fetch(url.toString(), {
      headers: {
        'xi-api-key': apiKey,
      },
      next: { revalidate: 300 },
    });

    if (!response.ok) {
      throw new Error(`ElevenLabs API error: ${response.status} ${response.statusText}`);
    }

    const data: ElevenLabsResponse = await response.json();

    // Filter conversations by start time
    const filteredConversations = data.conversations.filter(
      (conv) => conv.start_time_unix_secs >= START_TIME_FILTER
    );

    allConversations.push(...filteredConversations);

    cursor = data.next_cursor;
    pageCount++;

    // Safety limit to prevent infinite loops
    if (pageCount >= MAX_PAGINATION_PAGES) {
      console.warn('Reached maximum pagination limit for ElevenLabs API');
      break;
    }
  } while (cursor);

  return allConversations;
}

/**
 * Fetch Calendly events with UTM tracking for kai/browser_use
 * Optimized: Only fetches events after START_TIME_FILTER and limits pagination
 */
async function fetchCalendlyEvents(): Promise<{
  booked: number;
  fulfilled: number;
  sessions: CalendlySession[];
}> {
  const apiKey = process.env.CALENDLY_API_KEY;
  if (!apiKey) {
    throw new Error('CALENDLY_API_KEY environment variable is not set');
  }

  const headers = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  // First, get current user info
  const userResponse = await fetch('https://api.calendly.com/users/me', {
    headers,
    cache: 'no-store',
  });

  if (!userResponse.ok) {
    throw new Error(`Calendly user API error: ${userResponse.status} ${userResponse.statusText}`);
  }

  const userData = await userResponse.json();
  const userUri = userData.resource.uri;
  const organizationUri = userData.resource.current_organization;

  // Fetch scheduled events for the user (only after START_TIME_FILTER)
  const allEvents: CalendlyEvent[] = [];
  let nextPageToken: string | undefined = undefined;
  let pageCount = 0;
  const MAX_CALENDLY_PAGES = 5; // Limit pagination for performance

  // Convert START_TIME_FILTER to ISO string for Calendly API
  const minStartTime = new Date(START_TIME_FILTER * 1000).toISOString();

  do {
    const eventsUrl = new URL('https://api.calendly.com/scheduled_events');
    eventsUrl.searchParams.set('organization', organizationUri);
    eventsUrl.searchParams.set('user', userUri);
    eventsUrl.searchParams.set('status', 'active');
    eventsUrl.searchParams.set('count', '100');
    eventsUrl.searchParams.set('min_start_time', minStartTime);

    if (nextPageToken) {
      eventsUrl.searchParams.set('page_token', nextPageToken);
    }

    const eventsResponse = await fetch(eventsUrl.toString(), {
      headers,
      cache: 'no-store',
    });

    if (!eventsResponse.ok) {
      throw new Error(`Calendly events API error: ${eventsResponse.status} ${eventsResponse.statusText}`);
    }

    const eventsData: CalendlyEventsResponse = await eventsResponse.json();
    allEvents.push(...eventsData.collection);

    nextPageToken = eventsData.pagination.next_page_token;
    pageCount++;

    if (pageCount >= MAX_CALENDLY_PAGES) {
      console.warn('Reached maximum pagination limit for Calendly events API');
      break;
    }
  } while (nextPageToken);

  // Filter events with kai/browser_use UTM tracking
  // Batch fetch invitees in parallel (max 10 at a time)
  const kaiEvents: CalendlySession[] = [];
  let booked = 0;
  let fulfilled = 0;

  // Process events in batches of 10 for invitee fetching
  const BATCH_SIZE = 10;
  for (let i = 0; i < allEvents.length; i += BATCH_SIZE) {
    const batch = allEvents.slice(i, i + BATCH_SIZE);

    const inviteePromises = batch.map(async (event) => {
      const eventUuid = event.uri.split('/').pop();
      if (!eventUuid) return null;

      try {
        const inviteesUrl = `https://api.calendly.com/scheduled_events/${eventUuid}/invitees`;
        const inviteesResponse = await fetch(inviteesUrl, {
          headers,
          cache: 'no-store',
        });

        if (!inviteesResponse.ok) return null;

        const inviteesData: CalendlyInviteesResponse = await inviteesResponse.json();
        return { event, invitees: inviteesData.collection };
      } catch {
        return null;
      }
    });

    const results = await Promise.all(inviteePromises);

    for (const result of results) {
      if (!result) continue;
      const { event, invitees } = result;

      // Check if any invitee has kai/browser_use in UTM tracking
      for (const invitee of invitees) {
        const tracking = invitee.tracking;
        if (!tracking) continue;

        const utmContent = tracking.utm_content?.toLowerCase() || '';
        const utmSource = tracking.utm_source?.toLowerCase() || '';

        if (utmContent.includes('kai') || utmContent.includes('browser_use') ||
            utmSource.includes('kai') || utmSource.includes('browser_use')) {
          booked++;

          const eventTime = new Date(event.start_time);
          const now = new Date();
          const isPast = eventTime < now;
          const isCanceled = event.status === 'canceled';

          if (isPast && !isCanceled) {
            fulfilled++;
          }

          kaiEvents.push({
            name: invitee.name || event.name,
            time: event.start_time,
            utm_content: tracking.utm_content || null,
            status: event.status,
          });
        }
      }
    }
  }

  return {
    booked,
    fulfilled,
    sessions: kaiEvents,
  };
}

/**
 * Calculate daily call counts for the last 7 days
 */
function calculateDailyCalls(conversations: ElevenLabsConversation[]): Record<string, number> {
  const dailyCalls: Record<string, number> = {};
  const now = new Date();

  // Initialize last 7 days with 0
  for (let i = 6; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dateKey = date.toISOString().split('T')[0];
    dailyCalls[dateKey] = 0;
  }

  // Count calls per day
  for (const conv of conversations) {
    const convDate = new Date(conv.start_time_unix_secs * 1000);
    const dateKey = convDate.toISOString().split('T')[0];

    if (dateKey in dailyCalls) {
      dailyCalls[dateKey]++;
    }
  }

  return dailyCalls;
}

/**
 * Check if a conversation is a voicemail based on summary title
 */
function isVoicemail(conversation: ElevenLabsConversation): boolean {
  const summaryTitle = conversation.call_summary_title?.toLowerCase() || '';
  return summaryTitle.includes('voicemail');
}

export async function GET() {
  try {
    // Fetch data from both APIs in parallel
    // Handle Calendly failures gracefully (token may be expired)
    const [conversations, calendlyData] = await Promise.all([
      fetchElevenLabsConversations(),
      fetchCalendlyEvents().catch((error) => {
        console.warn('Calendly fetch failed:', error.message);
        return { booked: 0, fulfilled: 0, sessions: [] };
      }),
    ]);

    // Process ElevenLabs conversations
    const completedCalls = conversations.filter((conv) => conv.status === 'done');
    const voicemails = completedCalls.filter(isVoicemail);
    const humanCalls = completedCalls.filter((conv) => !isVoicemail(conv));

    const attempted = conversations.length;
    const completed = completedCalls.length;
    const voicemailCount = voicemails.length;
    const humanCallCount = humanCalls.length;

    // Calculate average duration (only for completed calls)
    const totalDuration = completedCalls.reduce(
      (sum, conv) => sum + (conv.call_duration_secs || 0),
      0
    );
    const avgDuration = completed > 0 ? Math.round(totalDuration / completed) : 0;

    // Calculate success rate
    const successRate = attempted > 0 ? Math.round((completed / attempted) * 100) : 0;

    // Calculate human rate (non-voicemail calls / total completed)
    const humanRate = completed > 0 ? Math.round((humanCallCount / completed) * 100) : 0;

    // Get recent calls (last 10)
    const sortedConversations = [...conversations].sort(
      (a, b) => b.start_time_unix_secs - a.start_time_unix_secs
    );
    const recentCalls: RecentCall[] = sortedConversations.slice(0, 10).map((conv) => ({
      id: conv.conversation_id,
      time: new Date(conv.start_time_unix_secs * 1000).toISOString(),
      duration: conv.call_duration_secs || 0,
      status: conv.status,
      summary_title: conv.call_summary_title || null,
    }));

    // Calculate daily calls for last 7 days
    const dailyCalls = calculateDailyCalls(conversations);

    // Build response
    const data: DashboardData = {
      kai: {
        completed: humanCallCount,
        completedWithVoicemails: completed,
        voicemails: voicemailCount,
        attempted,
        scheduled: 0, // Placeholder for scheduled/pending calls if available
        successRate,
        avgDuration,
        humanRate,
      },
      calendly: calendlyData,
      total: {
        fulfilled: humanCallCount + calendlyData.fulfilled,
        okrTarget: 1000,
        okrDeadline: '2026-03-31',
      },
      recentCalls,
      dailyCalls,
      lastUpdated: new Date().toISOString(),
    };

    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching dashboard data:', error);

    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

    return NextResponse.json(
      { error: 'Failed to fetch dashboard data', details: errorMessage },
      { status: 500 }
    );
  }
}
