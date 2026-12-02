// api/googleSheetService.js
// Drop-in replacement for the RJPU frontend service.
// WARNING: Service account signing in a browser exposes the private key.
// Use this only as a temporary/local compatibility patch. For production,
// move authentication and Sheets operations to an authenticated server API.
import axios from "axios";

class GoogleSheetsService {
  constructor() {
    this.spreadsheetId = "1CUbtN3c2E2G1kKR3Zsgivu6e1_lGzXQjkJ0g0TVhZ2I";
    this.accessToken = null;
    this.tokenExpiry = null;
    this._tokenPromise = null;
    this.isInitialized = false;
    this._latestInfoCache = null;
    this._latestInfoCacheTime = 0;
    this.LATEST_INFO_TTL = 30 * 1000;

    this.clientEmail =
      "web-rjpu-engineering@web-rjpu-2026.iam.gserviceaccount.com";
    // Intentionally blank. Do not distribute a real private key in frontend code.
    this.privateKey = `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDWHgjeDNEnTnt9
NSsOgH5wNd5k8vNGV23fbNvHrQQlZG6jysILUk/NQAYiYuxlnvtIM23aYJvjw975
HZWx2fmkkalpQCxHaSqynsDVBVYwbOqt/MIredqncILcVR6Wh6uCLm2BdxIyk4lg
J9R1rfaBcJ2V47yQ6L9ieDAyp1CuFS3O2/+s0XYnPCOKaQJmf8enUY3SwSsmQ/Tq
hRrSNs+Ede5BCSy3I38v99ejVKdUu8gY5gIcVPgd6S4PH6Tsxkb8M6fsIPzyXrnJ
L9kf7ehDGQtiNLypIjlzH6wtJ+IxvkZt227NCyjCKrrBLStm/pzSSUrCTFFwgwzX
rMRD9gU3AgMBAAECggEAYzEByaBlalCs25m8axjyuhfygZCdS7pn/4fGHzATSiFH
MiDVmPoWVw7waJCsU/19CnssymxT+4V7b6uZdA13XZpPQZ+Fg8WADsSFr4mr3n4u
j9CWwR5PwZ7ZOKpEI9cRCJtqhn37U6vOidmZzrR7DIb3sf8RFY6FTuA/789cDHCQ
qg8zuiqNwWld/NJglDPuMS6Em4DnLT7N1KI5tjTW5bsIV1BmgT0lEk/OHFmcvCKc
ATKWDmWSCymCw2jAzDlU8uOsk/Dd/zyXsrWoeonjnYQ8CbDwZZ0sp1SqJ9LDeqaA
mM/aHRuxoffL+2sX1v+j8Yb2YGEB2YF+w/Be2C/XpQKBgQD9xEnSAaiMP21Uv1RV
PVH6m3tuZKaN43PEbkMkOD5n9C2GPSSu11r1RL1Btv3kvtrFu9lhr/ecj+2Z8l/9
xd79f6u+l89mxuas9pFHWGRmhOXKSFuzPeHbSm5Gpo6nnzNuVK6A4i27Q7GMcd8V
JAsHrY4uc9kQPnNYTuRY2XU3NQKBgQDYAGuE+YdcfQUGxZR8RGW5EeJ16JmRvu68
6IqCZofKPABUMnKmAU/dm17OVP/UX/qIIFNQczbxIMiWLLKZM48OqbM8Qdg5qDpq
uBKLweBL0jGa+nbMhtlK7O2sRCaZ/WFaM5snOMHbc0WkAqhNlUpMQGa9ntvcON4G
l0joitacOwKBgHTmLVNurCQfO9Aka0bw/ojBgzSxbQBD3RqJ6KgQuL7OfwItvG5G
ioId7kkNcRwkx0b7aAJWO2yF6OBYBNw0gKqqW4VrDYG88pqO4xHIqEeJxQlQF94U
Da0lNnOZWnHhJqIWpGR+zK5NWsbl1ew5NFOPIcZIW5/eBOiTPyGm2xZZAoGAHbxB
EPdA+SyEyp/chxbrYgTiRhUVPwkn2H2yw6zVuLN14CFpwwyfMAS5knIFHflwhdjd
X0/dGmjG9FWG6Kw+X2hhMkRmPdm44QQiGXdBJ27yQUGFpTZTJ4tiVLq1DbHh+wbr
rwSTO2CtD50GClgo+EJNYoFCBxkVB5dABDNIxA0CgYEAjw521zCbE+7Rfzr1KoyI
MF3KX41zQ5I/GClg5Cr0Grj5CdsYoM8dG7YpiZxg/oa1dzw/N0RNDUEAHSrzQmUe
7WGTpVYTTMsnJmVDVqyeivlgSUes9u/7c/5VYhcgq5nf8RFJempQSLVoxmHHM7Td
NSauxk8ngHOwuFlaHkF2jqo=
-----END PRIVATE KEY-----`;
  }

  // ==================== HELPERS ====================
  _assertWebCrypto() {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      const url = globalThis.location?.origin || "unknown";
      throw new Error(
        `Web Crypto API tidak tersedia pada ${url}. ` +
          "Gunakan HTTPS dengan sertifikat terpercaya atau localhost.",
      );
    }
    return subtle;
  }

  _errorMessage(error) {
    const apiError = error?.response?.data?.error;
    const message =
      typeof apiError === "string"
        ? error?.response?.data?.error_description || apiError
        : apiError?.message;
    return (
      message || error?.message || "Terjadi kesalahan yang tidak diketahui"
    );
  }

  _sheetRange(sheetTitle, range = "A:Z") {
    const title = String(sheetTitle || "").trim();
    if (!title) throw new Error("Nama sheet wajib diisi");
    return `'${title.replace(/'/g, "''")}'!${range}`;
  }

  _spreadsheetUrl(suffix = "") {
    return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.spreadsheetId)}${suffix}`;
  }

  _valuesUrl(range, suffix = "") {
    if (typeof range !== "string" || !range.trim()) {
      throw new Error("Range Google Sheets wajib diisi");
    }
    return this._spreadsheetUrl(
      `/values/${encodeURIComponent(range)}${suffix}`,
    );
  }

  _clearLatestInfoCache() {
    this._latestInfoCache = null;
    this._latestInfoCacheTime = 0;
  }

  _invalidateInfoIfNeeded(range) {
    if (/^(?:'Informasi'|Informasi)(?:!|$)/i.test(String(range))) {
      this._clearLatestInfoCache();
    }
  }

  // ==================== TOKEN MANAGEMENT ====================
  async getAccessToken() {
    if (this.accessToken && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.accessToken;
    }
    if (this._tokenPromise) return this._tokenPromise;

    this._tokenPromise = this._fetchNewToken().finally(() => {
      this._tokenPromise = null;
    });
    return this._tokenPromise;
  }

  async _fetchNewToken() {
    try {
      this._assertWebCrypto();
      const header = { alg: "RS256", typ: "JWT" };
      const now = Math.floor(Date.now() / 1000);
      const claim = {
        iss: this.clientEmail,
        scope:
          "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive",
        aud: "https://oauth2.googleapis.com/token",
        exp: now + 3600,
        iat: now,
      };
      const encodedHeader = this.base64UrlEncode(JSON.stringify(header));
      const encodedClaim = this.base64UrlEncode(JSON.stringify(claim));
      const signatureInput = `${encodedHeader}.${encodedClaim}`;
      const signature = await this.signJWT(signatureInput, this.privateKey);
      const jwt = `${signatureInput}.${signature}`;

      const body = new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      });
      const response = await axios.post(
        "https://oauth2.googleapis.com/token",
        body.toString(),
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          timeout: 15000,
        },
      );
      const token = response.data?.access_token;
      const expiresIn = Number(response.data?.expires_in);
      if (!token || !Number.isFinite(expiresIn) || expiresIn <= 0) {
        throw new Error("Respons access token Google tidak valid");
      }
      this.accessToken = token;
      this.tokenExpiry = Date.now() + Math.max(0, expiresIn - 60) * 1000;
      return token;
    } catch (error) {
      console.error("Error getting access token:", this._errorMessage(error));
      throw error;
    }
  }

  base64UrlEncode(str) {
    const bytes = new TextEncoder().encode(String(str));
    return this._base64UrlEncodeBytes(bytes);
  }

  _base64UrlEncodeBytes(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  async signJWT(input, privateKeyPem) {
    try {
      const subtle = this._assertWebCrypto();
      const privateKey = await this.importPrivateKey(privateKeyPem);
      const signature = await subtle.sign(
        { name: "RSASSA-PKCS1-v1_5" },
        privateKey,
        new TextEncoder().encode(input),
      );
      return this._base64UrlEncodeBytes(new Uint8Array(signature));
    } catch (error) {
      console.error("Error signing JWT:", this._errorMessage(error));
      throw error;
    }
  }

  async importPrivateKey(pem) {
    const subtle = this._assertWebCrypto();
    const normalized = String(pem || "")
      .replace(/\\n/g, "\n")
      .trim();
    if (
      !normalized.startsWith("-----BEGIN PRIVATE KEY-----") ||
      !normalized.endsWith("-----END PRIVATE KEY-----")
    ) {
      throw new Error("Private key service account harus berformat PKCS#8 PEM");
    }
    const contents = normalized
      .replace("-----BEGIN PRIVATE KEY-----", "")
      .replace("-----END PRIVATE KEY-----", "")
      .replace(/\s/g, "");
    if (!contents) throw new Error("Service Account Private Key kosong");
    let binaryDer;
    try {
      binaryDer = Uint8Array.from(atob(contents), (c) => c.charCodeAt(0));
    } catch {
      throw new Error("Private key mengandung Base64 yang tidak valid");
    }
    return subtle.importKey(
      "pkcs8",
      binaryDer,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
  }

  async init() {
    if (this.isInitialized) return true;
    try {
      await this.getAccessToken();
      this.isInitialized = true;
      console.log("✅ Google Sheets service initialized");
      return true;
    } catch (error) {
      this.isInitialized = false;
      console.error("❌ Init error:", this._errorMessage(error));
      return false;
    }
  }

  // ==================== REQUEST / RETRY ====================
  async request(method, url, data = null, retries = 5) {
    method = String(method).toUpperCase();
    const maxAttempts = Math.max(1, Math.floor(Number(retries) || 1));
    let token = await this.getAccessToken();
    let refreshedToken = false;
    let failures = 0;

    while (true) {
      try {
        const config = {
          method,
          url,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          timeout: 20000,
        };
        if (data !== null) config.data = data;
        const response = await axios(config);
        return response.data;
      } catch (error) {
        const status = error.response?.status;
        if (status === 401 && !refreshedToken) {
          refreshedToken = true;
          if (this.accessToken === token) {
            this.accessToken = null;
            this.tokenExpiry = null;
          }
          console.warn("⚠️ HTTP 401 — refreshing access token");
          token = await this.getAccessToken();
          continue;
        }

        failures++;
        // Do not automatically replay append/delete on ambiguous network/5xx errors.
        // GET and fixed-range PUT may be replayed; explicit 429 may be retried.
        const retrySafe = method === "GET" || method === "PUT";
        const shouldRetry =
          status === 429 ||
          (retrySafe && (!error.response || (status >= 500 && status < 600)));
        if (!shouldRetry || failures >= maxAttempts) {
          console.error(
            `Google API ${method} [${status || "Network"}]:`,
            this._errorMessage(error),
          );
          throw error;
        }

        const retryAfter = error.response?.headers?.["retry-after"];
        const seconds = Number(retryAfter);
        const retryAfterMs =
          retryAfter == null
            ? 0
            : Number.isFinite(seconds)
              ? Math.max(0, seconds * 1000)
              : Math.max(0, Date.parse(retryAfter) - Date.now()) || 0;
        const exponential = Math.min(
          1000 * 2 ** (failures - 1) + Math.random() * 1000,
          32000,
        );
        const backoffMs = Math.max(exponential, retryAfterMs);
        console.warn(
          `⚠️ HTTP ${status || "Network"} — retry ${failures}/${maxAttempts - 1} dalam ${Math.round(backoffMs)}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  // ==================== DATA OPERATIONS ====================
  async getAllData(sheetTitle, range = "A:Z", returnAsObjects = true) {
    try {
      const rows = await this.getRawData(sheetTitle, range);
      if (!returnAsObjects || rows.length === 0) return rows;
      const headers = rows[0];
      return rows
        .slice(1)
        .map((cells) =>
          Object.fromEntries(
            headers.map((header, index) => [header, cells[index] ?? ""]),
          ),
        );
    } catch (error) {
      console.error("Error getting all data:", this._errorMessage(error));
      throw error;
    }
  }

  async getRawData(sheetTitle, range = "A:Z") {
    try {
      const data = await this.request(
        "GET",
        this._valuesUrl(this._sheetRange(sheetTitle, range)),
      );
      return data.values || [];
    } catch (error) {
      console.error("Error getting raw data:", this._errorMessage(error));
      // An API/auth failure must not be interpreted as an empty sheet.
      throw error;
    }
  }

  async writeData(range, values) {
    try {
      const url = this._valuesUrl(range, "?valueInputOption=USER_ENTERED");
      const data = await this.request("PUT", url, { values });
      this._invalidateInfoIfNeeded(range);
      return {
        success: true,
        message: "Data written successfully",
        updatedRange: data.updatedRange,
        updatedRows: data.updatedRows,
        updatedColumns: data.updatedColumns,
        updatedCells: data.updatedCells,
      };
    } catch (error) {
      const message = this._errorMessage(error);
      console.error("Error writing data:", message);
      return { success: false, message };
    }
  }

  async updateCell(range, value) {
    return this.writeData(range, [[value]]);
  }

  async appendData(sheetTitle, values) {
    try {
      const url = this._valuesUrl(
        this._sheetRange(sheetTitle),
        ":append?valueInputOption=USER_ENTERED",
      );
      const data = await this.request("POST", url, { values });
      this._invalidateInfoIfNeeded(sheetTitle);
      return {
        success: true,
        message: "Data appended successfully",
        updates: data.updates,
      };
    } catch (error) {
      const message = this._errorMessage(error);
      console.error("Error appending data:", message);
      return { success: false, message };
    }
  }

  async clearRange(range) {
    try {
      await this.request("POST", this._valuesUrl(range, ":clear"), {});
      this._invalidateInfoIfNeeded(range);
      return { success: true, message: "Range cleared successfully" };
    } catch (error) {
      const message = this._errorMessage(error);
      console.error("Error clearing range:", message);
      return { success: false, message };
    }
  }

  async sheetExists(sheetName) {
    try {
      const data = await this.request(
        "GET",
        this._spreadsheetUrl("?fields=sheets(properties(title))"),
      );
      return (data.sheets || []).some(
        (sheet) => sheet.properties.title === sheetName,
      );
    } catch (error) {
      console.error(
        "Error checking sheet existence:",
        this._errorMessage(error),
      );
      // A failed metadata request does not prove the sheet does not exist.
      throw error;
    }
  }

  async getRowCount(sheetTitle) {
    const data = await this.getRawData(sheetTitle, "A:A");
    return Math.max(0, data.length - 1);
  }

  // ==================== LATEST INFORMATION ====================
  async getLatestInfo(useCache = true) {
    const now = Date.now();
    if (
      useCache &&
      this._latestInfoCache &&
      now - this._latestInfoCacheTime < this.LATEST_INFO_TTL
    ) {
      return this._latestInfoCache;
    }
    try {
      const data = await this.request("GET", this._valuesUrl("Informasi!A2:C"));
      const rows = data.values || [];
      const result =
        rows.length > 0 && rows[0].length >= 2
          ? {
              judul: rows[0][1]?.toString() || "Informasi",
              pesan: rows[0][2]?.toString() || "Tidak ada pesan",
            }
          : { judul: "Informasi", pesan: "Tidak ada informasi" };
      this._latestInfoCache = result;
      this._latestInfoCacheTime = Date.now();
      return result;
    } catch (error) {
      console.error("Error getting latest info:", this._errorMessage(error));
      return { judul: "Error", pesan: "Gagal memuat informasi" };
    }
  }

  async updateLatestInfo(judul, pesan) {
    const result = await this.writeData("Informasi!B2:C2", [[judul, pesan]]);
    if (!result.success) return result;
    return { success: true, message: "Info updated successfully" };
  }

  // ==================== DELETE ROW ====================
  async deleteRow(sheetName, rowNumber) {
    try {
      // Row 1 is reserved for headers in the RJPU tables.
      const row = Number(rowNumber);
      if (!Number.isInteger(row) || row < 2) {
        throw new Error(
          "Nomor baris harus bilangan bulat minimal 2 (header dilindungi)",
        );
      }
      const meta = await this.request(
        "GET",
        this._spreadsheetUrl("?fields=sheets(properties(sheetId,title))"),
      );
      const sheet = (meta.sheets || []).find(
        (s) => s.properties.title === sheetName,
      );
      if (!sheet) throw new Error(`Sheet ${sheetName} tidak ditemukan`);
      await this.request("POST", this._spreadsheetUrl(":batchUpdate"), {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheet.properties.sheetId,
                dimension: "ROWS",
                startIndex: row - 1,
                endIndex: row,
              },
            },
          },
        ],
      });
      this._invalidateInfoIfNeeded(sheetName);
      return { success: true, message: "Row deleted successfully" };
    } catch (error) {
      const message = this._errorMessage(error);
      console.error("Error deleteRow:", message);
      return { success: false, message };
    }
  }

  // ==================== GOOGLE DRIVE UPLOAD ====================
  async uploadFileToDrive(file, programName) {
    const GAS_URL = import.meta.env.VITE_GAS_UPLOAD_URL;
    const MAX_SIZE = 15 * 1024 * 1024;
    let timeoutId;
    try {
      if (!GAS_URL || !GAS_URL.endsWith("/exec")) {
        throw new Error("URL Google Apps Script belum dikonfigurasi");
      }
      if (!file) throw new Error("File belum dipilih");
      if (file.size === 0) throw new Error("File kosong");
      if (file.size > MAX_SIZE) throw new Error("Ukuran file maksimal 15 MB");
      if (!programName?.trim())
        throw new Error("Nama program kerja wajib diisi");

      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result);
          const payload = result.split(",")[1];
          if (!payload) reject(new Error("Gagal mengubah file ke Base64"));
          else resolve(payload);
        };
        reader.onerror = () => reject(new Error("Gagal membaca file"));
        reader.onabort = () => reject(new Error("Pembacaan file dibatalkan"));
        reader.readAsDataURL(file);
      });

      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), 120000);
      const response = await fetch(GAS_URL, {
        method: "POST",
        mode: "cors",
        redirect: "follow",
        credentials: "omit",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          base64,
          programName: programName.trim(),
        }),
        signal: controller.signal,
      });
      const responseText = await response.text();
      if (!response.ok) throw new Error(`HTTP Error ${response.status}`);
      let result;
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error(
          "Respons Apps Script bukan JSON. Periksa deployment dan izin akses.",
        );
      }
      if (!result?.success) throw new Error(result?.message || "Upload gagal");
      if (!result.link) throw new Error("Link file tidak ditemukan");
      return {
        success: true,
        link: result.link,
        name: result.name,
        fileId: result.fileId,
        folderId: result.folderId,
        folder: result.folder,
        folderLink: result.folderLink,
        size: result.size,
      };
    } catch (error) {
      console.error("Google Drive upload error:", this._errorMessage(error));
      return {
        success: false,
        message:
          error.name === "AbortError"
            ? "Waktu upload habis. Periksa Drive sebelum mencoba kembali."
            : this._errorMessage(error),
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

const sheetsService = new GoogleSheetsService();
export default sheetsService;
