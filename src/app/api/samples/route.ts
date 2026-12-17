/**
 * 이 파일이 하는 일
 * GET /api/samples 라우트입니다. 가상 RFP 6건의 요약 목록과 가상 데이터 고지를 돌려줍니다.
 * 판정 결과는 담지 않아 첫 화면에서 정답이 새지 않습니다.
 * 필요한 환경변수: 없음
 */

import { NextResponse } from "next/server";
import { rfps } from "@/lib/data/rfps";

export async function GET() {
  return NextResponse.json({
    samples: rfps.map((rfp) => ({
      id: rfp.id,
      title: rfp.title,
      client: rfp.client,
      budget: rfp.budget / 10000,
      sector: rfp.sector,
    })),
    notice: "모든 회사, 기관, 금액은 가상입니다.",
  });
}
