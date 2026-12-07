import { apiService } from "../../shared/services/api.service.js";

export class ProfileService {
  constructor(api = apiService) {
    this.api = api;
  }

  getProfile() {
    return this.api.get("/users/me");
  }

  updateProfile(data) {
    return this.api.put("/users/me", data);
  }

  enableTwoFactor() {
    return this.api.post("/auth/2fa/enable", {});
  }

  verifyTwoFactor(token) {
    return this.api.post("/auth/2fa/verify", { token });
  }

  disableTwoFactor(token) {
    return this.api.post("/auth/2fa/disable", { token });
  }
}
