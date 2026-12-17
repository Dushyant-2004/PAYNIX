import { ApiError } from "@/lib/api/api-error";

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    const body = request.body;
    if (!body) throw new ApiError(400, "Request body is required.", "INVALID_JSON");

    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        throw new ApiError(413, "Request body is too large.", "PAYLOAD_TOO_LARGE");
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Request body must be valid JSON.", "INVALID_JSON");
  }
}

export function getPagination(url: URL) {
  const page = Number(url.searchParams.get("page") ?? 1);
  const limit = Number(url.searchParams.get("limit") ?? 20);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10_000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new ApiError(400, "Invalid pagination values.", "INVALID_PAGINATION");
  }

  return { page, limit, skip: (page - 1) * limit };
}

export function assertObjectId(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new ApiError(400, "Invalid record identifier.", "INVALID_ID");
  }
}

export function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}
