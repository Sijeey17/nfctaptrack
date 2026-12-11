import ConfirmModal from "../../components/ConfirmModal";
import { logAdminAction } from "../../lib/auditLog";
import { useEffect,useMemo,useState } from "react";
import { useRouter } from "next/router";
import { FiSearch,FiMail,FiPhone,FiEdit2,FiTrash2,FiPlus } from "react-icons/fi";
import supabase from "../../lib/supabase";
import AdminShell from "../../components/AdminShell";

const PAGE_SIZE=9;
export default function OwnersPage(){
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingOwner, setDeletingOwner] = useState(false);
  const router=useRouter();
  const [owners,setOwners]=useState([]);
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(1);
  const [name,setName]=useState("");
  const [studentId,setStudentId]=useState("");
  const [contact,setContact]=useState("");
  const [email,setEmail]=useState("");
  const [editingId,setEditingId]=useState(null);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(()=>{(async()=>{const {data:{user}}=await supabase.auth.getUser();
    if(!user){router.push("/login");
      return;
    }
    const { data, error } = await supabase.from("Owners_Table").select("*").eq("is_deleted", false);
    if(error)setNotice("Could not load owners.");
    else setOwners(data||[]);
  })();},[router]);

  const filtered=useMemo(()=>owners.filter(o=>[o.name,o.student_id,o.owner_email,o.contact].some(v=>String(v||"").toLowerCase().includes(search.toLowerCase()))),[owners,search]);
  const pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  const current=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE);

  function clear(){
    setName("");
    setStudentId("");
    setContact("");
    setEmail("");
    setEditingId(null);
    setNotice("");
  }

  async function saveOwner(e){e.preventDefault();
    if(!name.trim()||!studentId.trim()||!contact.trim()||!email.trim()){
      setNotice("Complete each field before saving.");
      return;
    }setBusy(true);
    const result=editingId?await supabase.from("Owners_Table").update({name:name.trim(),contact:contact.trim(),owner_email:email.trim()}).eq("student_id",editingId):await supabase.from("Owners_Table").insert([{name:name.trim(),student_id:studentId.trim(),contact:contact.trim(),owner_email:email.trim()}]);
    setBusy(false);
    if(result.error){setNotice(result.error.message||"Could not save this owner.");
      return;
    }
    
    const previousOwner = editingId
      ? owners.find((owner) => owner.student_id === editingId)
      : null;

    await logAdminAction({
      action: editingId ? "Updated Owner" : "Added Owner",
      entityType: "owner",
      entityId: studentId.trim(),
      ownerId: studentId.trim(),
      details: {
        owner_name: name.trim(),
        student_id: studentId.trim(),
        contact: contact.trim(),
        email: email.trim(),
        previous_values: previousOwner
          ? {
              name: previousOwner.name,
              contact: previousOwner.contact,
              email: previousOwner.owner_email,
            }
          : null,
      },
    });
    
    setNotice(editingId?"Owner details updated.":"Owner added to the directory.");
    clear();
    const { data, error } = await supabase
      .from("Owners_Table")
      .select("*")
      .eq("is_deleted", false);

    if (error) {
      console.error("Could not refresh owners:", error);
    } else {
      setOwners(data || []);
    }
  }

  function edit(o){setEditingId(o.student_id);
    setName(o.name||"");
    setStudentId(o.student_id||"");
    setContact(o.contact||"");
    setEmail(o.owner_email||"");
    setNotice("");
    window.scrollTo({top:0,behavior:"smooth"});
  }

  function remove(id) {
    const owner = owners.find((item) => item.student_id === id);

    if (owner) {
      setDeleteTarget(owner);
    }
  }

  
  async function confirmRemoveOwner() {
    if (!deleteTarget || deletingOwner) return;

    setDeletingOwner(true);

    const owner = deleteTarget;
    const deletionBatchId = crypto.randomUUID();
    const deletedAt = new Date().toISOString();

    let linkedItemsUpdated = false;

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your administrator session could not be verified.");
      }

      // Get the owner's currently active items.
      const { data: linkedItems, error: lookupError } = await supabase
        .from("Items_Table")
        .select("item_code, item_name, status, owner_id")
        .eq("owner_id", owner.student_id)
        .eq("is_deleted", false);

      if (lookupError) throw lookupError;

      // Move linked items to Trash using the same batch ID.
      const { error: itemsError } = await supabase
        .from("Items_Table")
        .update({
          is_deleted: true,
          deleted_at: deletedAt,
          deleted_by: user.email || "Unknown administrator",
          deletion_batch_id: deletionBatchId,
        })
        .eq("owner_id", owner.student_id)
        .eq("is_deleted", false);

      if (itemsError) throw itemsError;

      linkedItemsUpdated = true;

      // Move the owner to Trash.
      const { data: updatedOwner, error: ownerError } = await supabase
        .from("Owners_Table")
        .update({
          is_deleted: true,
          deleted_at: deletedAt,
          deleted_by: user.email || "Unknown administrator",
          deletion_batch_id: deletionBatchId,
        })
        .eq("student_id", owner.student_id)
        .eq("is_deleted", false)
        .select("student_id");

      if (ownerError) throw ownerError;

      if (!updatedOwner || updatedOwner.length === 0) {
        throw new Error("Owner was not found or has already been deleted.");
      }

      // Record the owner deletion and affected items.
      const { error: logError } = await logAdminAction({
        action: "Deleted Owner",
        entityType: "owner",
        entityId: owner.student_id,
        ownerId: owner.student_id,
        details: {
          owner_name: owner.name,
          student_id: owner.student_id,
          email: owner.owner_email,
          contact: owner.contact,
          deletion_type: "soft_delete",
          deletion_batch_id: deletionBatchId,
          deleted_items: (linkedItems || []).map((item) => ({
            item_code: item.item_code,
            item_name: item.item_name,
            previous_status: item.status,
          })),
        },
      });

      if (logError) {
        console.error("Owner deletion audit log failed:", logError);
      }

      setOwners((previous) =>
        previous.filter((item) => item.student_id !== owner.student_id)
      );

      setDeleteTarget(null);
      setNotice(
        `Owner moved to Trash along with ${(linkedItems || []).length} linked item(s).`
      );
    } catch (error) {
      console.error("Could not move owner to Trash:", error);

      // Roll back the linked items if the owner update failed.
      if (linkedItemsUpdated) {
        const { error: rollbackError } = await supabase
          .from("Items_Table")
          .update({
            is_deleted: false,
            deleted_at: null,
            deleted_by: null,
            deletion_batch_id: null,
          })
          .eq("deletion_batch_id", deletionBatchId);

        if (rollbackError) {
          console.error("Could not roll back linked items:", rollbackError);

          setNotice(
            "The owner deletion failed and some linked items may still be in Trash. Please check the records."
          );
        } else {
          setNotice(error.message || "Could not move this owner to Trash.");
        }
      } else {
        setNotice(error.message || "Could not move this owner to Trash.");
      }
    } finally {
      setDeletingOwner(false);
    }
  }

  return <AdminShell>
    <div className="page-content">
      <div className="page-heading">
        <div>
          <div className="eyebrow">People directory</div>
          <h1 className="page-title">Owners</h1>
          <p className="page-subtitle">Keep contact details current so belongings can get back to the right people.</p>
        </div>
        <div className="stat-card" style={{padding:"12px 17px",boxShadow:"none"}}>
          <div className="stat-top">Total owners
            <span className="stat-value" style={{fontSize:20,margin:"0 0 0 12px"}}>{owners.length}</span>
          </div>
        </div>
      </div>
      <div className="form-layout">
        <section className="form-card">
          <h2>{editingId?"Update owner":"Add an owner"}</h2>
          <p className="form-intro">Enter the owner&apos;s student ID and contact information.</p>
          <form onSubmit={saveOwner}>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="owner-name">Full name</label>
                <input id="owner-name" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Alex Santos"/>
              </div>
              <div className="field">
                <label htmlFor="student-id">Student ID</label>
                <input id="student-id" value={studentId} readOnly={!!editingId} onChange={e=>setStudentId(e.target.value)} placeholder="e.g. 2024001234"/>
              </div>
              <div className="field">
                <label htmlFor="owner-contact">Contact number</label>
                <input id="owner-contact" value={contact} onChange={e=>setContact(e.target.value)} placeholder="e.g. +63 912 345 6789"/>
              </div>
              <div className="field">
                <label htmlFor="owner-email">Email address</label>
                <input id="owner-email" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/>
              </div>
            </div>
            {notice&&<div className={`notice ${notice.startsWith("Could")||notice.startsWith("Complete")?"error":""}`} role="status">{notice}</div>}
            <div className="form-actions">
              <button type="button" className="button" onClick={clear}>Clear</button>
              <button className="button button-primary" disabled={busy}><FiPlus/>{busy?"Saving…":editingId?"Save changes":"Add owner"}</button>
            </div>
          </form>
        </section>
        <aside className="info-card">
          <h3>Owner records</h3>
          <p>Student ID is the key that connects each registered item to its owner.</p>
          <ul>
            <li>Search by name, ID, email, or phone.</li>
            <li>Updating an owner keeps linked items connected.</li>
            <li>Moving an owner to Trash also moves their active linked items. You can restore them later.</li>
          </ul>
        </aside>
      </div>
      <section className="panel" style={{marginTop:20}}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Owner directory</h2>
            <p className="panel-description">{filtered.length} {filtered.length===1?"record":"records"}</p>
          </div>
          <div className="search-box">
            <FiSearch className="search-symbol"/>
            <input aria-label="Search owners" placeholder="Search owners" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/>
          </div>
        </div>
        <div style={{padding:16}}>
          <div className="owner-grid">{current.map(o=>
            <article className="owner-card" key={o.student_id}>
              <div className="owner-card-top">
                <div className="avatar">{(o.name||"?").split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase()}</div>
                <div>
                  <h3>{o.name||"Unnamed owner"}</h3>
                  <p>Student ID · {o.student_id}</p>
                </div>
              </div>
              <div className="owner-detail">
                <FiPhone/>{o.contact||"No phone number"}
              </div>
              <div className="owner-detail">
                <FiMail/>{o.owner_email||"No email address"}
              </div>
              <div className="owner-actions">
                <button className="button button-small" onClick={()=>edit(o)}><FiEdit2/> Edit</button>
                <button className="button button-small button-danger" onClick={()=>remove(o.student_id)}><FiTrash2/> Delete</button>
              </div>
            </article>)}
          </div>{current.length===0&&<div className="table-empty">{owners.length?"No owners match your search.":"No owners yet. Add an owner above to get started."}</div>}
        </div>{filtered.length>0&&<div className="pagination">
          <span>Page {page} of {pages}</span>
          <div className="page-numbers">
            <button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button>
            <button disabled={page===pages} onClick={()=>setPage(page+1)}>Next</button>
          </div>
        </div>}
      </section>
    </div>

    
    <ConfirmModal
      open={!!deleteTarget}
      title="Move this owner to Trash?"
      message={
        deleteTarget
          ? `Move ${deleteTarget.name} (Student ID: ${deleteTarget.student_id}) and all currently active items linked to this owner to Trash? You can restore them later.`
          : ""
      }
      confirmText="Move to Trash"
      cancelText="Cancel"
      danger
      busy={deletingOwner}
      onCancel={() => !deletingOwner && setDeleteTarget(null)}
      onConfirm={confirmRemoveOwner}
    />

  </AdminShell>;
}
