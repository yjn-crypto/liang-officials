# 梁陳官班與將軍班檢索

GitHub Pages：<https://yjn-crypto.github.io/liang-officials/>

本頁依《隋書·百官上》《隋書·禮儀六》及余江南校訂表格，提供：

- 梁官班、陳官品對讀；
- 天監七年、大通三年梁將軍班與陳將軍班對讀；
- 官職／將軍號相關的輿服、員額、職掌等制度原文；
- 按官職查《梁書》《陳書》任官人物、所記時間、前後官與原文出處；
- 別名與複合官名換算（包括安成王長史、西昌侯長史等）；
- 四張可切換原文表及命中項定位。

## 資料與頁面

```text
index.html                 頁面結構
styles.css                 響應式樣式
app.js                     本地檢索、換算、表格渲染與深鏈
data/officials-data.js     規範化原文資料與映射規則
data/office-passages.js    輿服與職官制度節引、適用官名及底本段號
```

頁面不依賴服務端或外部 API，可由 GitHub Pages 直接部署。

## 任官史料

任官證文採《蕭梁十八班官職任官史料彙編》Word 定稿的 205 個班位、分職與合檢條目，共 7,502 條。網站沿用原編的姓名、任官性質、紀年、卷段、引文和前後官。按書篩選指記載出處，兩書所敘人物亦可任於其他朝代。每條記載分別保留，條數不能直接當作任次。

資料目錄在 `data/appointments/index.js`，首次點選官職時按需載入同目錄的記載檔。更新同格式的 Word 定稿後可用 Python 匯入，再執行專案的資料檢查。

```sh
python3 scripts/import-appointments.py "/path/to/萧梁十八班官职任官史料汇编.docx"
node scripts/validate-data.mjs
```

## 刺史年表

舊版內置的刺史年表已移除。依使用者提供工作簿重建的 502—556 年蕭梁刺史年表，已遷至：

<https://yjn-crypto.github.io/western-jin-yearbook/liang-governor-yearbook.html>

## 校勘原則

- 表格保持原文次序；校訂、推定內容另加標記。
- 大通三年將軍班依論文論證排為二品以上二十八班、位不登二品六班，共三十四班；《隋書》“四十四班”的原文異文仍在說明中保留。
- 無法由原文直接對應的輿服或其它制度標為現有引文未見直接條文，不自動補造。
