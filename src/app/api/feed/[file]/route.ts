import { answerFeed } from "@/features/data-feed/serve";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  return answerFeed(req, file);
}
