export const SHEET_ID = "1PImkkw3DEsbZ8Vaveqmc-nyPkP_xQhoAGfesPeE1_fY";

/** "2025 Apr Onwards", the master tab. The app only ever READS this one. */
export const MASTER_GID = 0;

/** "Copy of 2025 Apr Onwards". The only tab the app may WRITE to (completions, yellow rows). */
export const COPY_GID = 1182035153;

export const MASTER_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=${MASTER_GID}`;
