import IAssignment from '@double-agent/collect-controller/interfaces/IAssignment';
export { IAssignment };
export default class AssignmentsClient {
    readonly userId: string;
    private readonly baseUrl;
    private readonly token;
    constructor(userId: string);
    downloadAssignmentProfiles(assignmentId: string, filesDir: string): Promise<void>;
    /**
     * Downloads the profiles of all this user's assignments into filesDir (individual/<id>/raw-data/..., and
     * overtime-<pickType>/<id>/...).
     */
    downloadAll(filesDir: string): Promise<void>;
    activate(assignmentId: string): Promise<IAssignment>;
    /**
     * Create and activate a single assignment. Its profiles stay with collect-controller until they are downloaded
     * (downloadAssignmentProfiles or downloadAll).
     */
    createSingleUserAgentIdAssignment(userAgentId: string): Promise<IAssignment>;
    /**
     * Creates an assignment for each user agent in the file (and the over-time sessions). The file is read here and
     * its contents sent, so collect-controller can run on another machine.
     */
    start(params: {
        userAgentsToTestPath: string;
    }): Promise<IAssignment[]>;
    finish(): Promise<void>;
    private get;
    private request;
}
