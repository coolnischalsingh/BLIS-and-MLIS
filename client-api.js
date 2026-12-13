// client-api.js — Frontend to Backend API & Razorpay Integration (UTF-8)

const DEFAULT_API_BASE = 'https://api.your-domain.in/api/v1';

export class LisApiClient {
  constructor(options = {}) {
    this.baseUrl = options.baseUrl || window.LIS_API_BASE_URL || DEFAULT_API_BASE;
    this.getToken = typeof options.getToken === 'function' ? options.getToken : () => null;
  }

  _buildHeaders(includeAuth = false, extraHeaders = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };

    if (includeAuth) {
      const token = this.getToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
    return headers;
  }

  // 1. Open-Entry Public Catalog (No login required)
  async getPublicCourses({ programme = '', lang = 'hi', search = '' } = {}) {
    const params = new URLSearchParams();
    if (programme && programme !== 'ALL') params.set('programme', programme);
    if (lang) params.set('lang', lang);
    if (search.trim()) params.set('search', search.trim());

    const res = await fetch(`${this.baseUrl}/public/courses?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || 'कोर्स सूची लोड नहीं हो सकी।');
    }
    return data;
  }

  // 2. Course Blocks, Units & Reference/Pro Metadata
  async getCourseSyllabus(courseCode, lang = 'hi') {
    if (!courseCode) throw new Error('कोर्स कोड आवश्यक है।');
    const params = new URLSearchParams({ lang });
    const res = await fetch(
      `${this.baseUrl}/public/courses/${encodeURIComponent(courseCode)}/syllabus?${params.toString()}`,
      { method: 'GET', headers: { Accept: 'application/json' } }
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || 'सिलेबस जानकारी नहीं मिल सकी।');
    }
    return data;
  }

  // 3. Protected / Pro PDF Access (Returns 60-second signed URL or lock status)
  async getAssetAccessUrl(assetId, lang = 'hi') {
    if (!assetId) throw new Error('एसेट ID आवश्यक है।');
    const params = new URLSearchParams({ lang });

    const res = await fetch(
      `${this.baseUrl}/assets/${encodeURIComponent(assetId)}/download?${params.toString()}`,
      {
        method: 'GET',
        headers: this._buildHeaders(true),
      }
    );

    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      return { requiresLogin: true, message: data.message || 'कृपया पहले लॉगिन करें।' };
    }
    if (res.status === 403) {
      return { locked: true, message: data.message || 'यह प्रीमियम सामग्री है।' };
    }
    if (!res.ok) {
      throw new Error(data.message || data.error || 'फ़ाइल एक्सेस करने में त्रुटि हुई।');
    }
    return data; // { url, expiresInSeconds: 60 }
  }

  // 4. Create Razorpay Order on Server (Price is always authoritative on backend)
  async createPaymentOrder(planCode) {
    if (!planCode) throw new Error('प्लान कोड चुनना आवश्यक है।');

    const res = await fetch(`${this.baseUrl}/payments/create-order`, {
      method: 'POST',
      headers: this._buildHeaders(true),
      body: JSON.stringify({ planCode }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || 'पेमेंट ऑर्डर नहीं बन सका।');
    }
    return data; // { orderId, amount, currency, keyId }
  }

  // 5. Open Razorpay Checkout Modal (Final activation happens via server webhook)
  async openRazorpayCheckout({ planCode, userPrefill = {}, onModalClosed, onPaymentSubmitted }) {
    if (typeof window.Razorpay !== 'function') {
      throw new Error('Razorpay SDK लोड नहीं हुआ है।');
    }

    const orderData = await this.createPaymentOrder(planCode);

    return new Promise((resolve, reject) => {
      const options = {
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'IGNOU BLIS & MLIS Study Hub',
        description: `Optional Plan: ${planCode}`,
        order_id: orderData.orderId,
        prefill: {
          name: userPrefill.name || '',
          email: userPrefill.email || '',
          contact: userPrefill.contact || '',
        },
        handler: function (response) {
          if (typeof onPaymentSubmitted === 'function') {
            onPaymentSubmitted(response);
          }
          resolve(response);
        },
        modal: {
          ondismiss: function () {
            if (typeof onModalClosed === 'function') {
              onModalClosed();
            }
            reject(new Error('भुगतान विंडो बंद कर दी गई।'));
          },
        },
        theme: {
          color: '#1d4ed8',
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (failureResponse) {
        reject(
          new Error(
            failureResponse?.error?.description || 'भुगतान असफल रहा। कृपया पुनः प्रयास करें।'
          )
        );
      });
      rzp.open();
    });
  }

  // 6. Request Presigned Assignment Upload URL (PDF <= 20 MB)
  async requestAssignmentUploadUrl({ courseCode, sessionCycle, fileName, fileSizeBytes }) {
    const res = await fetch(`${this.baseUrl}/assignments/upload-url`, {
      method: 'POST',
      headers: this._buildHeaders(true),
      body: JSON.stringify({
        courseCode,
        sessionCycle,
        fileName,
        fileSizeBytes,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.error || 'अपलोड URL नहीं मिल सका।');
    }
    return data; // { submissionId, uploadUrl, key }
  }
}

// Default singleton instance for convenience
export const lisApi = new LisApiClient();