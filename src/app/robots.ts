/**
 * 이 파일이 하는 일
 * 가상 데이터 데모이므로 모든 검색엔진 크롤러의 수집을 막습니다.
 * 필요한 환경변수: 없음
 */

import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", disallow: "/" }],
  };
}
