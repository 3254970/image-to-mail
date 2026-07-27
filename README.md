# Image To Email

מערכת מינימלית שמורידה תמונה מקישור ישיר ושולחת אותה כקובץ מצורף למייל מוגדר מראש. אין שמירת תמונות, אין מסד נתונים, אין ניהול משתמשים.

## התקנה

```bash
npm install
```

## הגדרת משתני סביבה

ערכו את קובץ `.env` (נוצר כבר בפרויקט, בהתבסס על `.env.example`):

```env
PORT=3000
EMAIL_USER=your@gmail.com
EMAIL_PASSWORD=your_app_password
DESTINATION_EMAIL=your@gmail.com
```

> `EMAIL_PASSWORD` צריך להיות **App Password** של Gmail (לא הסיסמה הרגילה של החשבון). ניתן ליצור אחת בהגדרות האבטחה של חשבון Google, לאחר הפעלת אימות דו-שלבי.

## הרצה

```bash
npm start
```

השרת יעלה בכתובת `http://localhost:3000`.

## אבטחה שמומשה

- קבלת כתובות `http`/`https` בלבד.
- חסימת כתובות פנימיות/פרטיות/loopback (כולל בדיקה אחרי DNS resolution, וגם על כל קפיצת Redirect).
- טיפול ידני ב-Redirect (עד 5 קפיצות) כדי לאמת מחדש כל יעד.
- Timeout כולל של 15 שניות להורדה.
- הגבלת גודל קובץ ל-10MB (הן ברמת axios והן בבדיקה נוספת על ה-buffer).
- אימות `Content-Type` וגם בדיקת "magic bytes" של הקובץ שהתקבל (JPEG/PNG/GIF/WEBP/BMP).
- Rate limiting על נקודת הקצה `/send-image` (10 בקשות לדקה לכל IP).
- אין שמירה של התמונה על הדיסק — הכל בזיכרון (buffer), ונמחק לאחר סיום הבקשה.

## הערה לגבי ספריות

מעבר לספריות שהוזכרו במפרט (`axios`, `nodemailer`, `dotenv`), נוספו:
- `express` — שרת ה-HTTP עצמו.
- `express-rate-limit` — למימוש דרישת ה-Rate Limit.
- `ipaddr.js` — לזיהוי מדויק של טווחי IP פרטיים/פנימיים (IPv4 ו-IPv6) לצורך חסימת SSRF.
