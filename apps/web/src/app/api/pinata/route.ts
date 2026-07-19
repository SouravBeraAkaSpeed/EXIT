import { NextResponse } from "next/server";
import { z } from "zod";
import { keccak256, toBytes } from "viem";

export const runtime = "nodejs";

const metadataSchema = z.object({
  kind: z.string().min(1),
  name: z.string().min(1),
  content: z.record(z.unknown()),
});

type PinataResponse = {
  IpfsHash?: string;
  error?: string;
};

async function pinFile(file: File, jwt: string, name: string) {
  const body = new FormData();
  body.append("file", file, file.name || name);
  body.append("pinataMetadata", JSON.stringify({ name }));
  body.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));

  const response = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
    },
    body,
  });

  const payload = (await response.json()) as PinataResponse;
  if (!response.ok || !payload.IpfsHash) {
    throw new Error(payload.error || "Pinata file upload failed");
  }

  return `ipfs://${payload.IpfsHash}`;
}

async function pinJson(content: unknown, jwt: string, name: string) {
  const response = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      pinataOptions: { cidVersion: 1 },
      pinataMetadata: { name },
      pinataContent: content,
    }),
  });

  const payload = (await response.json()) as PinataResponse;
  if (!response.ok || !payload.IpfsHash) {
    throw new Error(payload.error || "Pinata JSON upload failed");
  }

  return `ipfs://${payload.IpfsHash}`;
}

export async function POST(request: Request) {
  try {
    const jwt = process.env.PINATA_JWT;
    if (!jwt) {
      return NextResponse.json({ error: "PINATA_JWT is not configured" }, { status: 503 });
    }

    const formData = await request.formData();
    const metadataRaw = formData.get("metadata");
    if (typeof metadataRaw !== "string") {
      return NextResponse.json({ error: "metadata is required" }, { status: 400 });
    }

    const metadata = metadataSchema.parse(JSON.parse(metadataRaw));
    const image = formData.get("image");
    let imageURI: string | null = null;

    if (image instanceof File && image.size > 0) {
      imageURI = await pinFile(image, jwt, `${metadata.kind}-image-${Date.now()}`);
    }

    const pinContent = {
      ...metadata,
      content: {
        ...metadata.content,
        image: imageURI,
      },
      pinnedAt: new Date().toISOString(),
    };
    const canonical = JSON.stringify(pinContent);
    const uri = await pinJson(pinContent, jwt, `${metadata.kind}-${metadata.name}`);

    return NextResponse.json({
      uri,
      hash: keccak256(toBytes(canonical)),
      imageURI,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Pinata error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}