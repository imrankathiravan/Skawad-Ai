import datetime as dt
import importlib.util
import pathlib
import tempfile
import unittest
from openpyxl import Workbook
from zipfile import ZipFile

MODULE=pathlib.Path(__file__).resolve().parents[1]/"excel_import.py"
SPEC=importlib.util.spec_from_file_location("excel_import",MODULE)
excel=importlib.util.module_from_spec(SPEC); SPEC.loader.exec_module(excel)

class ExcelImportTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.path=pathlib.Path(self.tmp.name)/"fixture.xlsx"
    def tearDown(self):
        self.tmp.cleanup()
    def workbook(self, row=None, sheet="Jadual", header=excel.HEADERS):
        book=Workbook(); page=book.active; page.title=sheet;page.append(header)
        page.append(list(row or ["T01","Cikgu Rekaan A","2A","2 Amanah","BM","Bahasa Melayu","Pagi","Isnin",1,dt.time(7,30),dt.time(8)]))
        book.save(self.path);book.close()
    def test_native_excel_time(self):
        self.workbook()
        result=excel.convert(self.path)
        self.assertIn("Pagi,Isnin,1,07:30,08:00",result)
    def test_text_codes_preserve_zeros(self):
        self.workbook(["001","Cikgu A","2A","2 Amanah","BM","BM","Pagi",1,1,"07:30","08:00"])
        self.assertIn("\n001,Cikgu A,",excel.convert(self.path))
    def test_formula_rejected(self):
        self.workbook(["T01","=1+1","2A","2 Amanah","BM","BM","Pagi",1,1,"07:30","08:00"])
        with self.assertRaisesRegex(ValueError,"formulas"):excel.convert(self.path)
    def test_unknown_layout(self):
        self.workbook(header=["teacher","subject"])
        with self.assertRaisesRegex(ValueError,"headers"):excel.convert(self.path)
    def test_worksheet_selection(self):
        self.workbook(sheet="Jadual Guru")
        with self.assertRaisesRegex(ValueError,"not found"):excel.convert(self.path)
        self.assertIn("Cikgu Rekaan A",excel.convert(self.path,"Jadual Guru"))
    def test_numeric_code_rejected(self):
        self.workbook([1,"Cikgu A","2A","2 Amanah","BM","BM","Pagi",1,1,"07:30","08:00"])
        with self.assertRaisesRegex(ValueError,"must be text"):excel.convert(self.path)
    def test_external_archive_rejected(self):
        with ZipFile(self.path,"w") as z:z.writestr("xl/externalLinks/externalLink1.xml","<x/>")
        with self.assertRaisesRegex(ValueError,"external"):excel.convert(self.path)
    def test_dtd_rejected(self):
        with ZipFile(self.path,"w") as z:z.writestr("xl/workbook.xml","<!DOCTYPE x><x/>")
        with self.assertRaisesRegex(ValueError,"DTD"):excel.convert(self.path)

if __name__=="__main__":unittest.main()
