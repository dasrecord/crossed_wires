import { enterRoom, errorResponse, identity, move, readBody, roomView, viewResponse } from "@/lib/supabase/server";

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params;
    return viewResponse(await roomView(code.toUpperCase(), await identity(request), new URL(request.url).searchParams.get("display") === "1"));
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await context.params; const id = await identity(request);
    const input = await readBody(request);
    return viewResponse(input?.type === "join" ? await enterRoom(code.toUpperCase(), id, input) : await move(code.toUpperCase(), id, input));
  } catch (error) { return errorResponse(error); }
}