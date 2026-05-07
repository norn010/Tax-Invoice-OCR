import json
import os
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


def main() -> int:
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: run_typhoon_ocr.py <file_path> <page_number>"}))
        return 2

    api_key = os.environ.get("TYPHOON_OCR_API_KEY") or os.environ.get("TYPHOON_API_KEY")
    if not api_key:
        print(json.dumps({"error": "TYPHOON_OCR_API_KEY is not set"}))
        return 3

    os.environ["TYPHOON_OCR_API_KEY"] = api_key

    try:
        from typhoon_ocr import ocr_document
    except Exception as exc:
        print(json.dumps({"error": f"Cannot import typhoon_ocr: {exc}"}))
        return 4

    file_path = sys.argv[1]
    page_number = int(sys.argv[2])

    try:
        text = ocr_document(pdf_or_image_path=file_path, page_num=page_number)
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        return 5

    print(json.dumps({"text": text}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
