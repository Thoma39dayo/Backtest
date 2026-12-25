"""Fetch the public French daily industry archive or unpack an existing local copy."""
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile
from io import BytesIO
import argparse

URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/12_Industry_Portfolios_daily_CSV.zip"
TARGET = Path(__file__).resolve().parent.parent / "backtest-local" / "industries25.csv"


def prepare(local, output):
    if output.exists():
        raise FileExistsError(f"Already exists: {output}. Reuse it or choose --output.")
    if local:
        archive = local
    else:
        with urlopen(URL, timeout=90) as res:
            archive = BytesIO(res.read(8_000_000))
    with ZipFile(archive) as zipped:
        files = [f for f in zipped.infolist() if f.filename.lower() == "12_industry_portfolios_daily.csv"]
        if len(files) != 1 or files[0].file_size > 20_000_000:
            raise ValueError("Expected the daily 12-industry CSV")
        data = zipped.read(files[0])
    if b"Average Value Weighted Returns" not in data:
        raise ValueError("Missing value-weighted returns")
    output.parent.mkdir(exist_ok=True, parents=True)
    with output.open("xb") as f:
        f.write(data)
    print(output)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--zip", type=Path)
    args.add_argument("--output", type=Path, default=TARGET)
    params = args.parse_args()
    prepare(params.zip, params.output)
